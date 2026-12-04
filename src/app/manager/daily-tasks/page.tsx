'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowUpRight, CheckCircle2, ClipboardList, Clock3, FileText, Plus, RefreshCw, Trash2, Users } from 'lucide-react';
import type { DailyTask, DailyWorkReport, TaskPriority, TaskRecurrence } from '@/types/dailyTasks';
import { getISTDateString } from '@/lib/dateUtils';

interface TeamMember { employeeId: string; name: string; designation?: string; }
const tabs = ['updates', 'assign', 'progress'] as const;
type Tab = typeof tabs[number];

function calcStreak(dates: Set<string>, today: string) {
  let streak = 0;
  const d = new Date(`${today}T00:00:00Z`);
  for (let i = 0; i < 60; i++, d.setUTCDate(d.getUTCDate() - 1)) {
    const dow = d.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    if (dates.has(d.toISOString().slice(0, 10))) streak++;
    else if (i > 0) break;
  }
  return streak;
}

function countMissed(dates: Set<string>, today: string) {
  let missed = 0;
  const d = new Date(`${today}T00:00:00Z`);
  for (let i = 1; i <= 7; i++) {
    d.setUTCDate(d.getUTCDate() - 1);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6 && !dates.has(d.toISOString().slice(0, 10))) missed++;
  }
  return missed;
}

export default function ManagerDailyTasksPage() {
  const [tab, setTab] = useState<Tab>('updates');
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [tasks, setTasks] = useState<DailyTask[]>([]);
  const [reports, setReports] = useState<DailyWorkReport[]>([]);
  const [history, setHistory] = useState<DailyWorkReport[]>([]);
  const [date, setDate] = useState(getISTDateString());
  const today = getISTDateString();
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState(getISTDateString());
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('One-time');
  const [comments, setComments] = useState<Record<string, string>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showNotSubmittedOnly, setShowNotSubmittedOnly] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const flash = useCallback((type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 3000);
  }, []);

  const load = useCallback(async () => {
    const from = getISTDateString(new Date(Date.now() - 30 * 86400000));
    try {
      const responses = await Promise.all([
        fetch('/api/v1/manager/team?limit=100'),
        fetch(`/api/v1/tasks?date=${today}&includeOverdue=1`),
        fetch(`/api/v1/work-reports?date=${date}`),
        fetch(`/api/v1/work-reports?from=${from}&to=${today}`),
      ]);
      if (responses.some((response) => !response.ok)) throw new Error('Unable to load team task and work log data.');
      const [teamRes, taskRes, reportRes, historyRes] = await Promise.all(responses.map((response) => response.json()));
      if ([teamRes, taskRes, reportRes, historyRes].some((json) => json?.success === false)) {
        throw new Error('Unable to load team task and work log data.');
      }
      setTeam((teamRes.data?.teamMembers || []).filter((member: TeamMember) => /intern/i.test(member.designation || '')));
      setTasks(taskRes.data || []);
      setReports(reportRes.data || []);
      setHistory(historyRes.data || []);
    } catch (error) {
      flash('error', error instanceof Error ? error.message : 'Unable to load team task and work log data.');
    }
  }, [date, today, flash]);
  useEffect(() => { load(); }, [load]);

  const handleAssign = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedIds.length || !title.trim()) return;
    setSaving(true);
    try {
      const response = await fetch('/api/v1/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ employeeIds: selectedIds, title: title.trim(), description, dueDate, priority, recurrence }) });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) { flash('error', json.message || 'Task assign nahi hua.'); return; }
      flash('success', `Assigned "${title.trim()}" to ${selectedIds.length} intern(s).`);
      setTitle(''); setDescription('');
      await load();
    } catch {
      flash('error', 'Task assign nahi hua.');
    } finally { setSaving(false); }
  };
  const saveReview = async (id: string, markReviewed = false) => {
    try {
      const res = await fetch(`/api/v1/work-reports/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ managerComment: comments[id] ?? reports.find(r => r._id === id)?.managerComment ?? '', markReviewed }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) { flash('error', json.message || 'Review save nahi hua.'); return; }
      flash('success', markReviewed ? 'Marked as reviewed.' : 'Comment saved.');
      await load();
    } catch {
      flash('error', 'Review save nahi hua.');
    }
  };
  const updateTaskStatus = async (task: DailyTask, status: string) => {
    try {
      const res = await fetch('/api/v1/tasks', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ taskId: task._id, status }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) { flash('error', json.message || 'Status update nahi hua.'); return; }
      await load();
    } catch {
      flash('error', 'Status update nahi hua.');
    }
  };
  const deleteTask = async (task: DailyTask) => {
    if (!window.confirm(`Delete "${task.title}"?`)) return;
    try {
      const res = await fetch(`/api/v1/tasks?taskId=${encodeURIComponent(String(task._id || ''))}`, { method: 'DELETE' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) { flash('error', json.message || 'Task delete nahi hua.'); return; }
      flash('success', 'Task deleted.');
      await load();
    } catch {
      flash('error', 'Task delete nahi hua.');
    }
  };
  const visibleTeam = selectedEmployeeId === 'all' ? team : team.filter(member => member.employeeId === selectedEmployeeId);
  const visibleReports = selectedEmployeeId === 'all' ? reports : reports.filter(report => report.employeeId === selectedEmployeeId);
  const visibleTasks = selectedEmployeeId === 'all' ? tasks : tasks.filter(task => task.employeeId === selectedEmployeeId);
  const notSubmitted = visibleTeam.filter(member => !reports.some(report => report.employeeId === member.employeeId));
  const notSubmittedCount = notSubmitted.length;
  const tabsLabel: Record<Tab, string> = { updates: 'Daily Updates', assign: 'Assign Tasks', progress: 'Team Progress' };

  return <div className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6">
    <header><h1 className="text-2xl font-bold text-slate-900">Daily Tasks &amp; Work Logs</h1><p className="mt-1 text-xs text-slate-500">Review intern clock-out summaries, assign daily tasks, and monitor weekly execution.</p></header>
    {notice && <div className={`rounded-xl px-4 py-2 text-xs font-semibold ${notice.type === 'success' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{notice.text}</div>}
    <nav className="inline-flex flex-wrap rounded-full border border-orange-100 bg-orange-50/70 p-1">{tabs.map(item => <button key={item} onClick={() => setTab(item)} className={`rounded-full px-4 py-2 text-xs font-semibold ${tab === item ? 'bg-white text-orange-700 shadow-sm' : 'text-slate-600 hover:text-orange-700'}`}>{tabsLabel[item]}{item === 'updates' && <span className="ml-2 rounded-full bg-orange-100 px-1.5 py-0.5 text-[10px]">{reports.filter((r) => r.reviewStatus === 'PENDING').length}</span>}{item === 'assign' && <span className="ml-2 rounded-full bg-orange-100 px-1.5 py-0.5 text-[10px]">{tasks.filter((t) => t.status !== 'Done').length}</span>}</button>)}</nav>

    {tab === 'updates' && <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-100 bg-white p-4"><div className="flex flex-wrap items-center gap-3"><input type="date" value={date} onChange={e => setDate(e.target.value)} className="rounded-xl border border-orange-100 bg-[#FFFAF5] px-3 py-2 text-xs"/><select value={selectedEmployeeId} onChange={e => setSelectedEmployeeId(e.target.value)} className="rounded-xl border border-orange-100 bg-[#FFFAF5] px-3 py-2 text-xs"><option value="all">All Interns ({team.length})</option>{team.map(m => <option key={m.employeeId} value={m.employeeId}>{m.name}</option>)}</select></div><button type="button" onClick={() => setShowNotSubmittedOnly((v) => !v)} className={`rounded-full px-3 py-2 text-xs font-semibold ${showNotSubmittedOnly ? 'bg-orange-600 text-white' : 'bg-orange-50 text-orange-700'}`}>Not submitted yet ({notSubmittedCount})</button></div>
      {!!notSubmitted.length && <section className="rounded-2xl border border-dashed border-orange-200 bg-orange-50/40 p-4"><div className="text-[11px] font-bold uppercase tracking-wider text-orange-800">Pending submission for {date}</div><div className="mt-2 flex flex-wrap gap-2">{notSubmitted.map(m => <span key={m.employeeId} className="rounded-full border border-orange-100 bg-white px-3 py-1.5 text-xs text-slate-700">{m.name} · {m.designation}</span>)}</div></section>}
      {visibleTasks.length > 0 && <section className="overflow-hidden rounded-2xl border border-orange-100 bg-white"><header className="border-b border-orange-100 px-5 py-3 text-xs font-bold uppercase">Assigned Tasks {selectedEmployeeId !== 'all' ? `· ${visibleTeam[0]?.name || ''}` : '· All Interns'}</header>{visibleTasks.map(task => <div key={task._id} className="flex flex-wrap items-center justify-between gap-2 border-b border-orange-50 px-5 py-3 text-xs"><span><b>{task.title}</b><span className="ml-2 text-slate-500">{visibleTeam.find(member => member.employeeId === task.employeeId)?.name}</span></span><span className="text-slate-500">Due {task.dueDate} · {task.status}</span></div>)}</section>}
      {selectedEmployeeId !== 'all' && visibleTasks.length === 0 && <div className="rounded-2xl border border-dashed border-orange-200 bg-white p-5 text-center text-xs text-slate-500">No tasks assigned to this intern.</div>}
      {!showNotSubmittedOnly && !visibleReports.length && <div className="rounded-2xl border border-dashed border-orange-200 bg-white p-8 text-center text-sm text-slate-500">No work reports submitted for this date and selection.</div>}
      {!showNotSubmittedOnly && visibleReports.map(report => { const member = team.find(m => m.employeeId === report.employeeId); const done = report.taskUpdates.filter(t => t.status === 'Done').length; const id = String(report._id); return <article key={id} className="space-y-3 rounded-2xl border border-orange-100 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-100 text-xs font-bold text-orange-700">{(member?.name || report.employeeId).split(' ').map(s => s[0]).slice(0,2).join('')}</div><div><div className="font-bold text-slate-900">{member?.name || report.employeeId}</div><div className="text-xs text-slate-500">{member?.designation || 'Intern'} · <Clock3 className="inline h-3 w-3" /> Out {report.clockOut || '—'} ({Number(report.hours).toFixed(1)} hrs)</div></div></div><div className="flex gap-2"><span className="rounded-full bg-orange-50 px-3 py-1.5 text-xs font-semibold">{done}/{report.taskUpdates.length} tasks done</span><span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${report.reviewStatus === 'REVIEWED' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{report.reviewStatus === 'REVIEWED' ? 'Reviewed' : 'Pending Review'}</span></div></div>
        {!!report.taskUpdates.length && <div><div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">Assigned task updates</div><div className="space-y-2">{report.taskUpdates.map(item => <div key={item.taskId} className="rounded-xl bg-[#FFFAF5] px-3 py-2 text-xs"><b>{item.taskTitle}</b><span className="float-right rounded-full bg-white px-2 py-0.5">{item.status}</span>{item.note && <p className="mt-1 text-slate-500">{item.note}</p>}</div>)}</div></div>}
        {!!report.extraWork.length && <div><div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Additional work</div><ul className="mt-1 list-disc pl-5 text-xs text-slate-700">{report.extraWork.map((line,i) => <li key={i}>{line}</li>)}</ul></div>}{report.blockers && <div className="flex gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-700"><AlertTriangle className="h-4 w-4"/>{report.blockers}</div>}
        <div className="flex flex-wrap gap-2 border-t border-orange-100 pt-3"><input value={comments[id] ?? report.managerComment ?? ''} onChange={e => setComments(p => ({...p,[id]:e.target.value}))} placeholder="Add manager feedback or next step..." className="min-w-[180px] flex-1 rounded-full border border-orange-100 bg-[#FFFAF5] px-4 py-2 text-xs"/><button onClick={() => saveReview(id)} className="rounded-full border border-orange-100 bg-orange-50 px-4 py-2 text-xs font-semibold">Save Comment</button>{report.reviewStatus !== 'REVIEWED' && <button onClick={() => saveReview(id,true)} className="rounded-full bg-orange-600 px-4 py-2 text-xs font-bold text-white"><CheckCircle2 className="mr-1 inline h-4 w-4"/>Mark Reviewed</button>}</div></article>; })}
    </div>}

    {tab === 'assign' && <div className="grid gap-5 lg:grid-cols-[minmax(300px,0.85fr)_minmax(0,1.15fr)]"><form onSubmit={handleAssign} className="space-y-4 rounded-2xl border border-orange-100 bg-white p-5"><h2 className="flex items-center gap-2 text-sm font-bold uppercase"><Plus className="h-4 w-4 text-orange-600"/>Assign Daily Task</h2><label className="block text-xs font-medium text-slate-600">Assign to intern(s)<div className="mt-2 flex flex-wrap gap-2">{team.map(m => <button key={m.employeeId} type="button" onClick={() => setSelectedIds(p => p.includes(m.employeeId) ? p.filter(id=>id!==m.employeeId) : [...p,m.employeeId])} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${selectedIds.includes(m.employeeId) ? 'bg-orange-600 text-white' : 'bg-orange-50 text-slate-700'}`}>{m.name.split(' ')[0]}</button>)}</div></label><label className="block text-xs font-medium text-slate-600">Task Title<input required value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Implement CSV export" className="mt-1 w-full rounded-xl border border-orange-100 bg-[#FFFAF5] px-3 py-2.5 text-xs"/></label><label className="block text-xs font-medium text-slate-600">Description (Optional)<textarea value={description} onChange={e=>setDescription(e.target.value)} rows={3} placeholder="Short instructions or acceptance criteria" className="mt-1 w-full rounded-xl border border-orange-100 bg-[#FFFAF5] px-3 py-2.5 text-xs"/></label><div className="grid grid-cols-2 gap-3"><label className="text-xs text-slate-600">Due Date<input type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)} className="mt-1 w-full rounded-xl border border-orange-100 bg-[#FFFAF5] px-2 py-2 text-xs"/></label><label className="text-xs text-slate-600">Priority<select value={priority} onChange={e=>setPriority(e.target.value as TaskPriority)} className="mt-1 w-full rounded-xl border border-orange-100 bg-[#FFFAF5] px-2 py-2 text-xs"><option>Low</option><option>Medium</option><option>High</option></select></label></div><label className="block text-xs text-slate-600">Recurrence<select value={recurrence} onChange={e=>setRecurrence(e.target.value as TaskRecurrence)} className="mt-1 w-full rounded-xl border border-orange-100 bg-[#FFFAF5] px-3 py-2 text-xs"><option>One-time</option><option>Daily</option></select></label><button disabled={saving || !selectedIds.length} className="w-full rounded-full bg-orange-600 py-2.5 text-xs font-bold text-white disabled:opacity-50">{saving ? 'Assigning…' : 'Assign Task'}</button></form>
      <section className="overflow-hidden rounded-2xl border border-orange-100 bg-white">
        <header className="flex justify-between border-b border-orange-100 px-5 py-4 text-xs font-bold uppercase">
          Active Team Tasks
          <span className="flex items-center gap-3 font-normal normal-case text-slate-500">
            {tasks.length} total
            <button type="button" onClick={load} className="inline-flex items-center gap-1 rounded-lg border border-orange-100 bg-white px-2 py-1 font-semibold text-orange-700 hover:bg-orange-50"><RefreshCw className="h-3 w-3" />Refresh</button>
          </span>
        </header>
        {tasks.map((task) => {
          const taskId = String(task._id || '');
          const isExpanded = expandedTaskId === taskId;
          const progressUpdates = task.progressUpdates || (task.notes ? [{ message: task.notes, createdAt: task.updatedAt }] : []);
          return (
            <div key={taskId} className="border-b border-orange-100 last:border-0">
              <div className="flex items-center justify-between gap-3 px-5 py-3.5">
                <button type="button" onClick={() => setExpandedTaskId(isExpanded ? null : taskId)} aria-expanded={isExpanded} className="min-w-0 flex-1 text-left">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                    {task.title}
                    <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px]">{task.status}</span>
                    {task.isBlocked && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">Blocked</span>}
                    {task.recurrence === 'Daily' && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px]">Daily</span>}
                    <span className="text-[11px] font-medium text-orange-700">{isExpanded ? 'Hide details' : 'View updates'}</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500">{team.find((m) => m.employeeId === task.employeeId)?.name || task.employeeId} · Due {task.dueDate} · {task.priority} priority</div>
                </button>
                <div className="flex shrink-0 items-center gap-1">
                  <select aria-label={`Update status for ${task.title}`} value={task.status} onChange={(e) => updateTaskStatus(task, e.target.value)} className="rounded-lg border border-orange-100 bg-white px-2 py-1 text-xs">
                    <option>To Do</option><option>In Progress</option><option>Done</option>
                  </select>
                  <button type="button" aria-label={`Delete ${task.title}`} onClick={() => deleteTask(task)} className="rounded-lg p-1.5 text-slate-400 hover:bg-orange-50 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
              {isExpanded && (
                <div className="space-y-3 bg-[#FFFAF5] px-5 pb-4 pt-1">
                  {task.description && <p className="text-xs text-slate-600">{task.description}</p>}
                  {task.isBlocked && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                      <b>Blocker reported by intern:</b> {task.blockerReason || 'No reason provided.'}
                    </div>
                  )}
                  <div className="rounded-xl border border-orange-100 bg-white p-3">
                    <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">Progress updates</div>
                    {progressUpdates.length ? (
                      <div className="space-y-2">
                        {progressUpdates.slice().reverse().map((update, index) => (
                          <div key={`${String(update.createdAt)}-${index}`} className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                            <div>{update.message}</div>
                            <div className="mt-1 text-[10px] text-slate-400">{update.employeeName || team.find((m) => m.employeeId === task.employeeId)?.name || task.employeeId} · {new Date(String(update.createdAt)).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">No progress updates sent yet.</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {!tasks.length && <div className="p-8 text-center text-xs text-slate-500">No active tasks.</div>}
      </section></div>}

    {tab === 'progress' && <section className="overflow-hidden rounded-2xl border border-orange-100 bg-white"><header className="flex items-center justify-between border-b border-orange-100 px-5 py-4"><div><h2 className="text-sm font-bold uppercase">Team Progress &amp; Reporting Consistency</h2><p className="text-xs text-slate-500">Click any intern to inspect recent daily work logs.</p></div><Link href="/manager/performance" className="text-xs font-semibold text-orange-600">View Performance Goals <ArrowUpRight className="inline h-3 w-3"/></Link></header>{team.map(member=>{const memberTasks=tasks.filter(t=>t.employeeId===member.employeeId);const done=memberTasks.filter(t=>t.status==='Done').length;const memberReports=history.filter(r=>r.employeeId===member.employeeId);const dates=new Set(memberReports.map(r=>r.date));const streak=calcStreak(dates,today);const missed=countMissed(dates,today);const isOpen=expanded===member.employeeId;return <div key={member.employeeId} className="border-b border-orange-100 last:border-0"><button onClick={()=>setExpanded(isOpen?null:member.employeeId)} className="grid w-full grid-cols-[1.2fr_1fr_auto_auto_auto_auto] items-center gap-4 px-5 py-4 text-left hover:bg-orange-50/40"><span><b className="block text-sm">{member.name}</b><small className="text-xs text-slate-500">{member.designation}</small></span><span className="text-xs">{done}/{memberTasks.length} tasks done <span className="ml-2 text-slate-400">{memberTasks.length?Math.round(done/memberTasks.length*100):0}%</span><span className="mt-1 block h-1.5 rounded-full bg-slate-100"><span className="block h-1.5 rounded-full bg-orange-600" style={{width:`${memberTasks.length?done/memberTasks.length*100:0}%`}}/></span></span><span className="text-xs font-semibold">🔥 {streak}d streak</span><span className={`text-xs ${missed ? 'font-semibold text-rose-600' : 'text-slate-400'}`}>{missed} missed (7d)</span><span className="text-xs text-orange-600">{memberReports.length} logs</span><span>⌄</span></button>{isOpen&&<div className="space-y-2 bg-orange-50/30 px-5 py-4">{memberReports.map(report=><div key={report._id} className="rounded-xl border border-orange-100 bg-white p-4 text-xs"><div className="flex justify-between"><b>{report.date}</b><span>{report.clockIn} – {report.clockOut} ({Number(report.hours).toFixed(1)} hrs) · {report.reviewStatus}</span></div><div className="mt-2">{report.taskUpdates.map(u=>`${u.taskTitle} (${u.status})${u.note?`: ${u.note}`:''}`).join(' · ')}</div>{report.extraWork.map(line=><div key={line} className="mt-1">• {line}</div>)}</div>)}{!memberReports.length&&<p className="text-xs text-slate-500">No work logs in the last 30 days.</p>}</div>}</div>})}</section>}
  </div>;
}
