import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { connectToDatabase } from '@/lib/mongodb';
import { getAuthContext, checkPermissions } from '@/lib/auth';
import { getISTDateString } from '@/lib/dateUtils';
import { validateWorkReportPayload } from '@/types/dailyTasks';

export const dynamic = 'force-dynamic';

async function getManagerTeamIds(db: any, organizationId: string, managerId: string) {
  const members = await db.collection('employees').find(
    { organizationId, $or: [{ managerId }, { reportingTo: managerId }] },
    { projection: { employeeId: 1 } }
  ).toArray();
  return members.map((member: any) => member.employeeId || String(member._id));
}

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  const perm = checkPermissions(auth);
  if (!perm.isAllowed) return NextResponse.json({ success: false, message: perm.message }, { status: perm.statusCode });
  const { db } = await connectToDatabase();
  const { searchParams } = new URL(req.url);
  const query: Record<string, any> = { organizationId: auth.organizationId };
  const date = searchParams.get('date');
  const from = searchParams.get('from');
  const to = searchParams.get('to');
  const employeeId = searchParams.get('employeeId');
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) query.date = date;
  else if ((from && /^\d{4}-\d{2}-\d{2}$/.test(from)) || (to && /^\d{4}-\d{2}-\d{2}$/.test(to))) {
    query.date = {
      ...(from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? { $gte: from } : {}),
      ...(to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? { $lte: to } : {}),
    };
  }
  if (auth.role === 'EMPLOYEE') query.employeeId = auth.employeeId || auth.userId;
  else if (auth.role === 'MANAGER') {
    const ids = await getManagerTeamIds(db, auth.organizationId, auth.employeeId || auth.userId);
    query.employeeId = employeeId && ids.includes(employeeId) ? employeeId : { $in: ids };
  } else if (employeeId) query.employeeId = employeeId;
  const reports = await db.collection('daily_work_reports').find(query)
    .sort({ date: -1, submittedAt: -1 })
    .limit(Math.min(Number(searchParams.get('limit')) || 100, 200))
    .toArray();
  return NextResponse.json({ success: true, data: reports });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthContext(req);
  const perm = checkPermissions(auth);
  if (!perm.isAllowed) return NextResponse.json({ success: false, message: perm.message }, { status: perm.statusCode });
  if (auth.role !== 'EMPLOYEE') {
    return NextResponse.json({ success: false, message: 'Employee access required.' }, { status: 403 });
  }
  const body = await req.json();
  const taskUpdates = Array.isArray(body.taskUpdates) ? body.taskUpdates.filter((item: any) =>
    item && typeof item.taskId === 'string' && typeof item.taskTitle === 'string' &&
    ['To Do', 'In Progress', 'Done'].includes(item.status) && typeof item.note === 'string'
  ) : [];
  const extraWork = Array.isArray(body.extraWork)
    ? body.extraWork.filter((line: unknown): line is string => typeof line === 'string').map((line: string) => line.trim()).filter(Boolean)
    : [];
  const blockers = typeof body.blockers === 'string' ? body.blockers.trim() : '';
  const error = validateWorkReportPayload(taskUpdates, extraWork);
  if (error) return NextResponse.json({ success: false, message: error }, { status: 400 });

  const { db } = await connectToDatabase();
  const orgId = auth.organizationId;
  const today = getISTDateString(new Date());
  const employeeId = auth.employeeId || auth.userId;
  const existing = await db.collection('daily_work_reports').findOne({ organizationId: orgId, employeeId, date: today });
  if (!existing) {
    return NextResponse.json({ success: false, message: 'Submit your report via clock-out first.' }, { status: 409 });
  }
  if (existing?.reviewStatus === 'REVIEWED') {
    return NextResponse.json({ success: false, message: 'This report has already been reviewed and is locked.' }, { status: 409 });
  }
  if (existing && getISTDateString(new Date(existing.submittedAt || existing.createdAt)) !== today) {
    return NextResponse.json({ success: false, message: 'Reports can only be edited on the day they are submitted.' }, { status: 409 });
  }
  const now = new Date();
  await db.collection('daily_work_reports').updateOne(
    { organizationId: orgId, employeeId, date: today },
    {
      $set: { taskUpdates, extraWork, blockers, reviewStatus: 'PENDING', submittedAt: now, updatedAt: now },
      $setOnInsert: { organizationId: orgId, employeeId, date: today, hours: Number(body.hours) || 0, managerComment: '', createdAt: now },
    },
    { upsert: true }
  );
  for (const item of taskUpdates) {
    if (ObjectId.isValid(item.taskId)) {
      await db.collection('daily_tasks').updateOne(
        { _id: new ObjectId(item.taskId), organizationId: orgId, employeeId },
        { $set: { status: item.status, updatedAt: now } }
      );
    }
  }
  return NextResponse.json({ success: true });
}
