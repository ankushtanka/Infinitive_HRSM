export type TaskPriority = 'Low' | 'Medium' | 'High';
export type TaskStatus = 'To Do' | 'In Progress' | 'Done';
export type TaskRecurrence = 'One-time' | 'Daily';
export type ReportReviewStatus = 'PENDING' | 'REVIEWED' | 'MISSING';

export interface DailyTask {
  _id?: string;
  organizationId: string;
  employeeId: string;
  assignedBy: string;
  title: string;
  description?: string;
  priority: TaskPriority;
  dueDate: string;
  recurrence: TaskRecurrence;
  status: TaskStatus;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface TaskUpdateItem {
  taskId: string;
  taskTitle: string;
  status: TaskStatus;
  note: string;
}

export interface DailyWorkReport {
  _id?: string;
  organizationId: string;
  employeeId: string;
  managerId?: string;
  date: string;
  attendanceId?: string;
  clockIn?: string;
  clockOut?: string;
  hours: number;
  taskUpdates: TaskUpdateItem[];
  extraWork: string[];
  blockers: string;
  submittedAt: Date | string;
  reviewStatus: ReportReviewStatus;
  managerComment: string;
  reviewedAt?: Date | string;
}

export function validateWorkReportPayload(
  taskUpdates: TaskUpdateItem[] = [],
  extraWork: string[] = []
): string | null {
  const hasTaskProgress = taskUpdates.some(
    (item) => item.note?.trim().length > 0 || item.status === 'Done' || item.status === 'In Progress'
  );
  const hasExtraWork = extraWork.some((line) => line.trim().length > 0);
  return hasTaskProgress || hasExtraWork
    ? null
    : 'Please update at least one assigned task or add a summary of what you worked on today before clocking out.';
}
