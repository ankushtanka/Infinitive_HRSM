'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { UserPlus, CalendarDays, CreditCard, BarChart3, Megaphone } from 'lucide-react';

interface QuickActionBarProps {
  onAddEmployee?: () => void;
  onLogLeave?: () => void;
  onCreateAnnouncement?: () => void;
}

export const QuickActionBar: React.FC<QuickActionBarProps> = ({
  onAddEmployee,
  onLogLeave,
  onCreateAnnouncement,
}) => {
  const router = useRouter();

  const actions = [
    {
      id: 'add-employee',
      label: 'Add Employee',
      icon: UserPlus,
      onClick: () => {
        if (onAddEmployee) onAddEmployee();
        else router.push('/admin/employees');
      },
    },
    {
      id: 'log-leave',
      label: 'Log Leave',
      icon: CalendarDays,
      onClick: () => {
        if (onLogLeave) onLogLeave();
        else router.push('/admin/leave');
      },
    },
    {
      id: 'run-payroll',
      label: 'Run Payroll',
      icon: CreditCard,
      onClick: () => router.push('/admin/payroll'),
    },
    {
      id: 'generate-report',
      label: 'Generate Report',
      icon: BarChart3,
      onClick: () => router.push('/admin/reports'),
    },
    {
      id: 'send-notice',
      label: 'Send Notice',
      icon: Megaphone,
      onClick: () => {
        if (onCreateAnnouncement) onCreateAnnouncement();
        else router.push('/admin/communication');
      },
    },
  ];

  return (
    <div className="w-full">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {actions.map((act) => {
          const Icon = act.icon;
          return (
            <button
              key={act.id}
              onClick={act.onClick}
              type="button"
              className="group flex h-12 items-center gap-3 rounded-lg border border-hrms-border bg-white px-3.5 shadow-2xs transition-all duration-150 hover:bg-orange-50 hover:border-orange-200 hover:shadow-xs active:scale-[0.99] cursor-pointer text-left"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-orange-50 text-orange-700 border border-orange-200/50 transition-colors group-hover:bg-orange-100">
                <Icon className="h-4 w-4" />
              </div>
              <span className="text-[13px] font-medium text-[#0F172A] group-hover:text-orange-800 truncate">
                {act.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
