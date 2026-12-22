'use client';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { AppearanceSettings } from '@/components/settings/AppearanceSettings';

export default function AppearancePage() {
  return <AdminLayout allowedRoles={['ADMIN', 'SUPER_ADMIN', 'HR']} breadcrumbs={[{ label: 'Settings', href: '/admin/settings' }, { label: 'Appearance & Branding' }]}>
    <AppearanceSettings />
  </AdminLayout>;
}
