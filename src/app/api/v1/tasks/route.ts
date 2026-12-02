import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { connectToDatabase } from '@/lib/mongodb';
import { getAuthContext, checkPermissions } from '@/lib/auth';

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
  const employeeIdParam = searchParams.get('employeeId');
  const query: Record<string, any> = { organizationId: auth.organizationId };
  const dueDate = searchParams.get('date');
  if (dueDate && /^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
  if (searchParams.get('includeOverdue') === '1') {
    query.$or = [{ dueDate }, { dueDate: { $lt: dueDate }, status: { $ne: 'Done' } }];
  } else {
    query.dueDate = dueDate;
  }
}
  if (auth.role === 'EMPLOYEE') {
    query.employeeId = auth.employeeId || auth.userId;
  } else if (auth.role === 'MANAGER') {
    const ids = await getManagerTeamIds(db, auth.organizationId, auth.employeeId || auth.userId);
    query.employeeId = employeeIdParam && ids.includes(employeeIdParam) ? employeeIdParam : { $in: ids };
  } else if (employeeIdParam) {
    query.employeeId = employeeIdParam;
  }

 const tasks = await db.collection('daily_tasks').find(query).sort({ createdAt: -1 }).toArray();
const assignerIds = Array.from(new Set(tasks.map((t: any) => String(t.assignedBy || '')).filter(Boolean)));
const nameById = new Map<string, string>();
if (assignerIds.length) {
  const people = await db.collection('employees').find(
    { organizationId: auth.organizationId, employeeId: { $in: assignerIds } },
    { projection: { employeeId: 1, name: 1, firstName: 1, lastName: 1 } }
  ).toArray();
  for (const p of people) {
    nameById.set(String(p.employeeId), p.name || `${p.firstName || ''} ${p.lastName || ''}`.trim());
  }
}
const data = tasks.map((t: any) => ({
  ...t,
  assignedByName: nameById.get(String(t.assignedBy)) || (t.selfAssigned ? 'Self' : 'Manager'),
}));
return NextResponse.json({ success: true, data })
}

export async function POST(req: NextRequest) {
  const auth = await getAuthContext(req);
  const perm = checkPermissions(auth);
  if (!perm.isAllowed) return NextResponse.json({ success: false, message: perm.message }, { status: perm.statusCode });
  const body = await req.json();
  if (auth.role === 'EMPLOYEE') {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const dueDate = typeof body.dueDate === 'string' ? body.dueDate : '';
    if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      return NextResponse.json({ success: false, message: 'title and a valid dueDate are required.' }, { status: 400 });
    }
    const { db } = await connectToDatabase();
    const now = new Date();
    const doc = {
      organizationId: auth.organizationId,
      employeeId: auth.employeeId || auth.userId,
      assignedBy: auth.employeeId || auth.userId,
      selfAssigned: true,
      title,
      description: typeof body.description === 'string' ? body.description.trim() : '',
      priority: ({ low: 'Low', medium: 'Medium', high: 'High' } as Record<string, string>)[body.priority] || 'Medium',
      estimatedHours: Number(body.estimatedHours) > 0 ? Number(body.estimatedHours) : 1,
      dueDate,
      recurrence: 'One-time',
      status: 'To Do',
      createdAt: now,
      updatedAt: now,
    };
    const result = await db.collection('daily_tasks').insertOne(doc);
    return NextResponse.json({ success: true, data: { ...doc, _id: result.insertedId } }, { status: 201 });
  }
  const employeeIds: string[] = Array.isArray(body.employeeIds)
    ? body.employeeIds.filter((id: unknown): id is string => typeof id === 'string' && Boolean(id.trim()))
    : typeof body.employeeId === 'string' ? [body.employeeId] : [];
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const dueDate = typeof body.dueDate === 'string' ? body.dueDate : '';
  if (!employeeIds.length || !title || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    return NextResponse.json({ success: false, message: 'employeeIds, title, and a valid dueDate are required.' }, { status: 400 });
  }

  const { db } = await connectToDatabase();
  const now = new Date();
  const orgId = auth.organizationId;
  const permittedIds = auth.role === 'MANAGER'
    ? await getManagerTeamIds(db, orgId, auth.employeeId || auth.userId)
    : null;
  const selectedIds = Array.from(new Set(employeeIds)).filter((id) => !permittedIds || permittedIds.includes(id));
  if (!selectedIds.length) return NextResponse.json({ success: false, message: 'No valid team members selected.' }, { status: 400 });

  const docs = selectedIds.map((employeeId) => ({
    organizationId: orgId,
    employeeId,
    assignedBy: auth.employeeId || auth.userId,
    title,
    description: typeof body.description === 'string' ? body.description.trim() : '',
    priority: ['Low', 'Medium', 'High'].includes(body.priority) ? body.priority : 'Medium',
    dueDate,
    recurrence: body.recurrence === 'Daily' ? 'Daily' : 'One-time',
    status: 'To Do',
    createdAt: now,
    updatedAt: now,
  }));
  await db.collection('daily_tasks').insertMany(docs);
  await db.collection('notifications').insertMany(selectedIds.map((employeeId) => ({
    organizationId: orgId,
    recipientEmployeeId: employeeId,
    title: 'New Daily Task Assigned',
    message: `${title} (Due: ${dueDate})`,
    type: 'TASK_ASSIGNED',
    read: false,
    createdAt: now,
  })));
  return NextResponse.json({ success: true, data: docs }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = await getAuthContext(req);
  const perm = checkPermissions(auth);
  if (!perm.isAllowed) return NextResponse.json({ success: false, message: perm.message }, { status: perm.statusCode });
  const body = await req.json();
  const { taskId, status } = body;
  if (typeof taskId !== 'string' || !ObjectId.isValid(taskId)) {
    return NextResponse.json({ success: false, message: 'Invalid taskId.' }, { status: 400 });
  }
  const updates: Record<string, any> = { updatedAt: new Date() };
  if (status !== undefined) {
    if (!['To Do', 'In Progress', 'Done'].includes(status)) {
      return NextResponse.json({ success: false, message: 'Invalid task status.' }, { status: 400 });
    }
    updates.status = status;
  }
  if (body.notes !== undefined) {
    if (typeof body.notes !== 'string' || body.notes.length > 3000) {
      return NextResponse.json({ success: false, message: 'Notes must be 3000 characters or fewer.' }, { status: 400 });
    }
    updates.notes = body.notes.trim();
  }
  if (body.isBlocked !== undefined) {
    if (typeof body.isBlocked !== 'boolean') {
      return NextResponse.json({ success: false, message: 'isBlocked must be a boolean.' }, { status: 400 });
    }
    updates.isBlocked = body.isBlocked;
    if (!body.isBlocked) updates.blockerReason = '';
  }
  if (body.blockerReason !== undefined) {
    if (typeof body.blockerReason !== 'string' || body.blockerReason.trim().length < 3 || body.blockerReason.length > 1000) {
      return NextResponse.json({ success: false, message: 'Please provide a blocker reason (3–1000 characters).' }, { status: 400 });
    }
    updates.blockerReason = body.blockerReason.trim();
  }
  if (body.isBlocked === true && !updates.blockerReason) {
    return NextResponse.json({ success: false, message: 'A blocker reason is required.' }, { status: 400 });
  }
  if (Object.keys(updates).length === 1) {
    return NextResponse.json({ success: false, message: 'No task changes provided.' }, { status: 400 });
  }
  const filter: Record<string, any> = { _id: new ObjectId(taskId), organizationId: auth.organizationId };
  if (auth.role === 'EMPLOYEE') filter.employeeId = auth.employeeId || auth.userId;
  const { db } = await connectToDatabase();
  if (auth.role === 'MANAGER') {
    filter.employeeId = { $in: await getManagerTeamIds(db, auth.organizationId, auth.employeeId || auth.userId) };
  }
  const existingTask = body.isBlocked === true && auth.role === 'EMPLOYEE'
    ? await db.collection('daily_tasks').findOne(filter, { projection: { title: 1, assignedBy: 1 } })
    : null;
  const result = await db.collection('daily_tasks').updateOne(filter, { $set: updates });
  if (!result.matchedCount) return NextResponse.json({ success: false, message: 'Task not found.' }, { status: 404 });
  if (existingTask && body.isBlocked === true) {
    await db.collection('notifications').insertOne({
      organizationId: auth.organizationId,
      recipientEmployeeId: existingTask.assignedBy,
      title: 'Intern reported a task blocker',
      message: `${auth.name || 'An intern'} is blocked on “${existingTask.title}”: ${updates.blockerReason}`,
      type: 'TASK_BLOCKED',
      read: false,
      createdAt: new Date(),
    });
  }
  return NextResponse.json({ success: true });
}

export async function DELETE(req: NextRequest) {
  const auth = await getAuthContext(req);
  const perm = checkPermissions(auth);
  if (!perm.isAllowed) return NextResponse.json({ success: false, message: perm.message }, { status: perm.statusCode });
  if (auth.role === 'EMPLOYEE') {
    return NextResponse.json({ success: false, message: 'Manager access required.' }, { status: 403 });
  }
  const taskId = new URL(req.url).searchParams.get('taskId') || '';
  if (!ObjectId.isValid(taskId)) {
    return NextResponse.json({ success: false, message: 'Invalid taskId.' }, { status: 400 });
  }
  const { db } = await connectToDatabase();
  const filter: Record<string, any> = { _id: new ObjectId(taskId), organizationId: auth.organizationId };
  if (auth.role === 'MANAGER') {
    filter.employeeId = { $in: await getManagerTeamIds(db, auth.organizationId, auth.employeeId || auth.userId) };
  }
  const result = await db.collection('daily_tasks').deleteOne(filter);
  return result.deletedCount
    ? NextResponse.json({ success: true })
    : NextResponse.json({ success: false, message: 'Task not found.' }, { status: 404 });
}