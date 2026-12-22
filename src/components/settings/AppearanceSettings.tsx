'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, CheckCircle2, LayoutDashboard, Loader2, Palette, RotateCcw, Save, Users, CalendarDays, Settings2 } from 'lucide-react';
import { DEFAULT_THEME, HEX_COLOR, OrganizationTheme, THEME_PRESETS, themeVariables } from '@/lib/organizationTheme';
import { OrganizationLogo, useOrganizationBranding } from '@/components/branding/OrganizationThemeProvider';

export function AppearanceSettings({ settingsHref = '/admin/settings' }: { settingsHref?: string }) {
  const { branding, loading, error, reload, saveTheme } = useOrganizationBranding();
  const [draft, setDraft] = useState<OrganizationTheme>(DEFAULT_THEME);
  const [hex, setHex] = useState(DEFAULT_THEME.primaryColor);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [saveError, setSaveError] = useState('');
  const saved = branding?.theme;
  const valid = draft.preset !== 'custom' || HEX_COLOR.test(hex);

  useEffect(() => {
    if (saved && !dirty) { setDraft(saved); setHex(saved.primaryColor); }
  }, [saved, dirty]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const choose = (next: OrganizationTheme) => {
    setDraft(next); setHex(next.primaryColor); setDirty(true); setMessage(''); setSaveError('');
  };
  const cancel = () => {
    const value = saved || DEFAULT_THEME;
    setDraft(value); setHex(value.primaryColor); setDirty(false); setMessage(''); setSaveError('');
  };
  const save = async () => {
    if (!valid || saving || !dirty) return;
    setSaving(true); setSaveError(''); setMessage('');
    try {
      await saveTheme(draft);
      setDirty(false);
      setMessage('Theme saved for your organisation. Other open workspaces update within a minute or when reopened.');
    } catch (reason) {
      setSaveError(reason instanceof Error ? reason.message : 'Could not save your theme. Please try again.');
    } finally { setSaving(false); }
  };

  if (loading) return <div className="flex items-center gap-3 rounded-xl border bg-white p-8" role="status"><Loader2 className="h-5 w-5 animate-spin" /> Loading appearance settings...</div>;
  if (!branding) return <div className="rounded-xl border bg-white p-8"><p role="alert">{error || 'Appearance settings are unavailable.'}</p><button className="mt-4 rounded-lg border px-4 py-2" onClick={() => void reload()}>Try again</button></div>;

  return <div className="space-y-6">
    <Link href={settingsHref} onClick={event => { if (dirty && !window.confirm('Discard your unsaved theme preview?')) event.preventDefault(); }}
      className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Back to settings</Link>
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-500"><Palette className="h-4 w-4" /> ORGANISATION BRANDING</div>
        <h2 className="text-2xl font-bold text-slate-900">Make this workspace yours</h2>
        <p className="mt-2 max-w-2xl text-sm text-slate-600">Choose a palette that feels like {branding.name}. Your saved theme applies to admin, manager, and employee workspaces.</p>
      </div>
      <span className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600">{dirty ? 'Unsaved preview' : 'Organisation theme'}</span>
    </div>

    {!branding.canManage && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">You can preview colours. Only an organisation administrator can save branding changes.</p>}
    {(error || saveError) && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{saveError || error}</p>}
    {message && <p role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"><CheckCircle2 className="h-5 w-5 shrink-0" />{message}</p>}

    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <fieldset disabled={saving}>
          <legend className="text-base font-bold text-slate-900">Start with a preset</legend>
          <p className="mb-4 mt-1 text-xs text-slate-500">Five coordinated palettes, ready to use.</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-2">
            {THEME_PRESETS.map(preset => <button type="button" key={preset.id} aria-pressed={draft.preset === preset.id}
              onClick={() => choose({ version: 1, preset: preset.id, primaryColor: preset.color })}
              className={`relative rounded-xl border-2 p-3 text-left transition hover:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${draft.preset === preset.id ? 'border-slate-900' : 'border-slate-100'}`}>
              <span className="mb-3 flex gap-1.5" aria-hidden="true">
                <span className="h-7 w-7 rounded-full" style={{ background: preset.color }} />
                <span className="h-7 w-7 rounded-full" style={{ background: themeVariables({ version: 1, preset: preset.id, primaryColor: preset.color })['--primary-light'] }} />
                <span className="h-7 w-7 rounded-full bg-slate-100" />
              </span>
              <span className="block text-xs font-bold text-slate-900">{preset.name}</span>
              <span className="mt-1 block text-[11px] text-slate-500">{preset.description}</span>
              {draft.preset === preset.id && <Check className="absolute right-3 top-3 h-4 w-4 text-slate-900" aria-hidden="true" />}
            </button>)}
            <button type="button" aria-pressed={draft.preset === 'custom'} onClick={() => choose({ ...draft, preset: 'custom' })}
              className={`rounded-xl border-2 p-3 text-left transition hover:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${draft.preset === 'custom' ? 'border-slate-900' : 'border-slate-100'}`}>
              <span className="mb-3 block h-7 w-7 rounded-full" style={{ background: 'conic-gradient(#ef4444, #eab308, #22c55e, #06b6d4, #6366f1, #d946ef, #ef4444)' }} aria-hidden="true" />
              <span className="block text-xs font-bold text-slate-900">Custom colour</span><span className="mt-1 block text-[11px] text-slate-500">Match your brand</span>
            </button>
          </div>
        </fieldset>

        <fieldset disabled={saving} className="border-t border-slate-100 pt-5">
          <legend className="sr-only">Custom brand colour</legend>
          <label htmlFor="brand-hex" className="text-sm font-bold text-slate-900">Brand colour</label>
          <p id="brand-colour-help" className="mb-3 mt-1 text-xs text-slate-500">Pick a colour or enter the HEX code from your brand guidelines.</p>
          <div className="flex items-center gap-3">
            <input type="color" aria-label="Choose brand colour" value={draft.primaryColor}
              onChange={event => choose({ version: 1, preset: 'custom', primaryColor: event.target.value.toUpperCase() })}
              className="h-11 w-14 cursor-pointer rounded-lg border border-slate-200 bg-white p-1" />
            <input id="brand-hex" type="text" spellCheck={false} maxLength={7} value={hex} aria-invalid={!valid}
              aria-describedby={`brand-colour-help${!valid ? ' brand-colour-error' : ''}`}
              onChange={event => {
                const value = event.target.value.toUpperCase();
                setHex(value); setDirty(true); setMessage(''); setSaveError('');
                setDraft(previous => ({ ...previous, preset: 'custom', primaryColor: HEX_COLOR.test(value) ? value : previous.primaryColor }));
              }} className="h-11 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 font-mono text-sm text-slate-900" />
          </div>
          {!valid && <p id="brand-colour-error" role="alert" className="mt-2 text-xs text-rose-700">Use # followed by six letters or numbers, for example #2563EB.</p>}
          <p className="mt-3 text-xs leading-relaxed text-slate-500">Button text and supporting shades adjust automatically for readability. Success, warning, and error colours keep their meaning.</p>
        </fieldset>
        <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-4">
          <OrganizationLogo className="h-10 w-10 rounded-lg bg-white object-contain p-1" />
          <div><p className="text-xs font-bold text-slate-800">{branding.name}</p><p className="mt-1 text-xs text-slate-500">Change your company name and logo in <Link href="/admin/settings" className="font-semibold underline">Organisation Settings</Link>.</p></div>
        </div>
      </div>

      <div className="min-w-0">
        <div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-bold text-slate-900">Live preview</h3><span className="text-xs text-slate-500">Only you see this preview</span></div>
        <div data-theme-preview="true" style={themeVariables(draft) as React.CSSProperties} className="overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex min-h-[385px]" style={{ background: 'var(--page-bg)' }}>
            <aside className="w-14 shrink-0 border-r p-2 sm:w-36 sm:p-3" style={{ background: 'var(--primary-pale)', borderColor: 'var(--primary-pale-border)' }}>
              <div className="mb-7 flex items-center gap-2 pt-1"><OrganizationLogo className="h-8 w-8 shrink-0 rounded-lg bg-white object-contain p-1" /><span className="hidden truncate text-[11px] font-bold text-slate-900 sm:block">{branding.name}</span></div>
              {[{ icon: LayoutDashboard, name: 'Overview' }, { icon: Users, name: 'People' }, { icon: CalendarDays, name: 'Attendance' }, { icon: Settings2, name: 'Settings' }].map((item, index) => <div key={item.name} className="mb-2 flex items-center gap-2 rounded-lg px-2 py-2.5 text-[11px] font-semibold"
                style={{ color: index === 0 ? 'var(--nav-active)' : 'var(--nav-inactive)', background: index === 0 ? 'var(--primary-light)' : 'transparent' }}><item.icon className="h-4 w-4 shrink-0" /><span className="hidden sm:block">{item.name}</span></div>)}
            </aside>
            <div className="min-w-0 flex-1 p-4 sm:p-5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Your workspace</p>
              <p className="mb-4 mt-1 text-lg font-bold text-slate-900">A productive day starts here</p>
              <div className="grid grid-cols-2 gap-2">
                {[['Team members', '128'], ['Present today', '116']].map(([label, value]) => <div key={label} className="rounded-xl border bg-white p-3" style={{ borderColor: 'var(--border)' }}><p className="text-[10px] text-slate-500">{label}</p><p className="mt-1 text-xl font-bold text-slate-900">{value}</p></div>)}
              </div>
              <div className="my-4 rounded-xl border bg-white p-3" style={{ borderColor: 'var(--border)' }}>
                <div className="flex items-center justify-between gap-2"><p className="text-xs font-bold text-slate-800">Team activity</p><span className="text-[10px] font-semibold" style={{ color: 'var(--brand-link)' }}>View report</span></div>
                <div className="mt-3 flex h-16 items-end gap-2" aria-label="Sample activity chart">{[45, 70, 55, 90, 65, 100, 80].map((height, index) => <div key={index} className="flex-1 rounded-t" style={{ height: `${height}%`, background: index === 5 ? 'var(--primary)' : 'var(--chart-light)' }} />)}</div>
              </div>
              <div className="flex flex-wrap items-center gap-2"><span className="rounded-lg px-3 py-2 text-[11px] font-bold" style={{ background: 'var(--primary)', color: 'var(--on-primary)' }}>Add team member</span><span className="rounded-lg border bg-white px-3 py-2 text-[11px] font-semibold text-slate-700" style={{ borderColor: 'var(--border)' }}>View team</span></div>
              <div className="mt-4 flex flex-wrap gap-2 text-[10px] font-semibold"><span className="rounded-full bg-emerald-50 px-2 py-1 text-emerald-800">Approved</span><span className="rounded-full bg-amber-50 px-2 py-1 text-amber-800">Pending</span><span className="rounded-full bg-rose-50 px-2 py-1 text-rose-800">Action needed</span></div>
            </div>
          </div>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-slate-500">Sample data for illustration. This changes your workspace colours; your records and workflows stay the same.</p>
      </div>
    </div>

    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <button type="button" disabled={saving} onClick={() => choose({ ...DEFAULT_THEME })} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"><RotateCcw className="h-4 w-4" /> Reset to default</button>
      <div className="flex items-center gap-3"><button type="button" onClick={cancel} disabled={!dirty || saving} className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 disabled:opacity-50">Cancel changes</button>
        <button type="button" onClick={() => void save()} disabled={!branding.canManage || !dirty || !valid || saving} className="theme-primary-button inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{saving ? 'Saving...' : 'Save organisation theme'}</button></div>
    </div>
  </div>;
}
