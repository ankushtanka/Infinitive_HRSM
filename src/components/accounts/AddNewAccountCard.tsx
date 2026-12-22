'use client';

import React from 'react';
import Link from 'next/link';
import { UserPlus, Sparkles } from 'lucide-react';

interface AddNewAccountCardProps {
  onOpenModal?: () => void;
  userRole?: string;
}

export const AddNewAccountCard: React.FC<AddNewAccountCardProps> = ({
  onOpenModal,
  userRole = 'ADMIN',
}) => {
  // Access Control check: Only SUPER_ADMIN, ADMIN, HR can see this card
  const isAuthorized = ['SUPER_ADMIN', 'ADMIN', 'HR'].includes(userRole.toUpperCase());

  if (!isAuthorized) {
    return null;
  }

  return (
    <div className="relative overflow-hidden rounded-xl border border-hrms-border bg-white p-5 shadow-xs transition-all duration-200 hover:border-orange-200 hover:shadow-sm">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-orange-700 border border-orange-200 shadow-2xs">
            <UserPlus className="h-5 w-5" />
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-[#0F172A] tracking-tight">Add New Account</h3>
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-0.5 text-[10px] font-semibold text-orange-700 border border-orange-200">
                <Sparkles className="h-3 w-3 text-orange-600" /> Secure Email OTP
              </span>
            </div>
            <p className="text-xs text-[#64748B] leading-relaxed max-w-lg">
              Create a secure user account and send email verification to the user.
            </p>
            <p className="text-[11px] text-[#64748B] font-medium pt-0.5">
              {userRole === 'SUPER_ADMIN'
                ? 'Create Super Admin, Admin, HR, Manager, or Employee accounts with secure email verification.'
                : 'Create employee, manager, HR or admin accounts with secure email verification.'}
            </p>
          </div>
        </div>

        <div className="w-full sm:w-auto shrink-0 pt-2 sm:pt-0">
          {onOpenModal ? (
            <button
              type="button"
              onClick={onOpenModal}
              className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 text-xs font-semibold text-hrms-on-primary shadow-xs hover:bg-orange-600 active:bg-orange-700 transition-all cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              <span>Add New Account</span>
            </button>
          ) : (
            <Link
              href="/admin/accounts/new"
              className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 text-xs font-semibold text-hrms-on-primary shadow-xs hover:bg-orange-600 active:bg-orange-700 transition-all"
            >
              <UserPlus className="h-4 w-4" />
              <span>Add New Account</span>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
};
