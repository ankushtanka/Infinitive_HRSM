'use client';

import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { DEFAULT_THEME, OrganizationBranding, OrganizationTheme, parseTheme, resolveTheme, themeVariables } from '@/lib/organizationTheme';
import { readSignInTheme, rememberSignInTheme, SIGN_IN_THEME_STORAGE_KEY } from '@/lib/signInTheme';

interface BrandingContext {
  branding: OrganizationBranding | null;
  loading: boolean;
  error: string;
  reload: () => Promise<void>;
  saveTheme: (theme: OrganizationTheme) => Promise<void>;
}
const Context = createContext<BrandingContext>({
  branding: null, loading: true, error: '', reload: async () => {}, saveTheme: async () => { throw new Error('Sign in to change branding.'); },
});
export const useOrganizationBranding = () => useContext(Context);
const useBrowserLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
const CHANGE_EVENT = 'ems-branding-updated';
const STORAGE_EVENT_KEY = 'ems-branding-change-v1';

function useDocumentTheme(theme: OrganizationTheme) {
  useBrowserLayoutEffect(() => {
    const root = document.documentElement;
    const variables = themeVariables(theme);
    Object.entries(variables).forEach(([key, value]) => root.style.setProperty(key, value));
    root.dataset.orgTheme = theme.preset;
    return () => {
      Object.keys(variables).forEach(key => root.style.removeProperty(key));
      delete root.dataset.orgTheme;
    };
  }, [theme]);
}

function SignInTheme({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<OrganizationTheme>(DEFAULT_THEME);
  const [ready, setReady] = useState(false);
  useDocumentTheme(theme);
  useBrowserLayoutEffect(() => {
    setTheme(readSignInTheme());
    setReady(true);
    const update = (event: StorageEvent) => {
      if (event.key === SIGN_IN_THEME_STORAGE_KEY || event.key === null) setTheme(readSignInTheme());
    };
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, []);
  return ready ? <>{children}</> : <div role="status" className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">Loading sign in...</div>;
}

function ThemeSession({ children, scope }: { children: React.ReactNode; scope: string }) {
  const [branding, setBranding] = useState<OrganizationBranding | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [theme, setTheme] = useState<OrganizationTheme>(DEFAULT_THEME);
  const [ready, setReady] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const active = useRef(true);
  const saving = useRef(false);
  const cacheKey = `ems-theme-v1:${scope}`;

  const remember = useCallback((value: OrganizationTheme) => {
    setTheme(value);
    rememberSignInTheme(value);
    try { sessionStorage.setItem(cacheKey, JSON.stringify(value)); } catch { /* Storage is optional. */ }
  }, [cacheKey]);

  useBrowserLayoutEffect(() => {
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) { setTheme(resolveTheme(JSON.parse(cached))); setReady(true); }
    } catch { /* Default theme remains available. */ }
  }, [cacheKey]);

  // Body portals inherit the saved theme. A different account uses its own session scope.
  useDocumentTheme(theme);

  const reload = useCallback(async () => {
    if (saving.current) return;
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    let timedOut = false;
    const timeout = window.setTimeout(() => { timedOut = true; request.abort(); }, 10000);
    try {
      const response = await fetch('/api/v1/settings/branding', { cache: 'no-store', signal: request.signal });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Could not load branding.');
      if (request.signal.aborted || !active.current) return;
      const data: OrganizationBranding = { ...result.data, theme: resolveTheme(result.data.theme) };
      setBranding(data);
      remember(data.theme);
      setError('');
    } catch (reason) {
      if ((!request.signal.aborted || timedOut) && active.current) setError(timedOut ? 'Branding took too long to load. Please try again.' : reason instanceof Error ? reason.message : 'Could not load branding.');
    } finally {
      window.clearTimeout(timeout);
      if (controller.current === request && active.current) { setLoading(false); setReady(true); }
    }
  }, [remember]);

  const saveTheme = useCallback(async (value: OrganizationTheme) => {
    if (!branding?.canManage) throw new Error('Only organisation administrators can change the theme.');
    if (saving.current) throw new Error('A theme is already being saved.');
    const validated = parseTheme(value);
    saving.current = true;
    controller.current?.abort();
    try {
      const response = await fetch('/api/v1/settings/branding', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(validated),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Could not save the theme.');
      if (!active.current) return;
      const saved = parseTheme(result.data);
      setBranding(previous => previous ? { ...previous, theme: saved } : previous);
      remember(saved);
      setError('');
      // Notify other tabs without storing company details or a global theme preference.
      try { localStorage.setItem(STORAGE_EVENT_KEY, JSON.stringify({ organizationId: branding.organizationId, at: Date.now() })); } catch { /* Optional. */ }
    } finally { saving.current = false; }
  }, [branding, remember]);

  useEffect(() => {
    active.current = true;
    // A branding outage must never prevent access to the rest of the workspace.
    const fallback = window.setTimeout(() => setReady(true), 2000);
    void reload();
    const refresh = () => { if (document.visibilityState === 'visible') void reload(); };
    const storage = (event: StorageEvent) => { if (event.key === STORAGE_EVENT_KEY) refresh(); };
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', storage);
    window.addEventListener(CHANGE_EVENT, refresh);
    document.addEventListener('visibilitychange', refresh);
    const interval = window.setInterval(refresh, 60000);
    return () => {
      active.current = false;
      window.clearTimeout(fallback);
      controller.current?.abort();
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', storage);
      window.removeEventListener(CHANGE_EVENT, refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [reload]);

  return <Context.Provider value={{ branding, loading, error, reload, saveTheme }}>{ready ? children :
    <div role="status" className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">Loading workspace...</div>
  }</Context.Provider>;
}

function SignedInTheme({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated } = useAuthStore();
  if (!isAuthenticated || !user) return <>{children}</>;
  const scope = `${user.id}:${user.organizationId || 'session'}`;
  return <ThemeSession key={scope} scope={scope}>{children}</ThemeSession>;
}

export function OrganizationThemeProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isWorkspace = /^\/(admin|employee|manager|super-admin)(\/|$)/.test(pathname || '');
  const isSignIn = /^\/(login|forgot-password|reset-password|verify-otp|verify-email|complete-account)\/?$/.test(pathname || '');
  if (isWorkspace) return <SignedInTheme>{children}</SignedInTheme>;
  return isSignIn ? <SignInTheme>{children}</SignInTheme> : <>{children}</>;
}

export function OrganizationLogo({ className = '' }: { className?: string }) {
  const { branding } = useOrganizationBranding();
  const [failedUrl, setFailedUrl] = useState('');
  const url = branding?.logoUrl || '';
  return <img src={url && failedUrl !== url ? url : '/infinitive-cloud-icon.png'}
    alt={`${branding?.name || 'Infinitive Cloud'} logo`} width={36} height={36}
    className={className} onError={() => { if (url) setFailedUrl(url); }} />;
}

export function OrganizationName() {
  const { branding } = useOrganizationBranding();
  return <>{branding?.name || 'Infinitive Cloud'}</>;
}
