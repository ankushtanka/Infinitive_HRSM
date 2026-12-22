'use client';
import { SuperAdminLayout } from '@/components/layout/SuperAdminLayout';
import { AppearanceSettings } from '@/components/settings/AppearanceSettings';

export default function AppearancePage() {
  return <SuperAdminLayout breadcrumbs={[{ label: 'Settings', href: '/super-admin/settings' }, { label: 'Appearance & Branding' }]}>
    <AppearanceSettings settingsHref="/super-admin/settings" />
  </SuperAdminLayout>;
}
