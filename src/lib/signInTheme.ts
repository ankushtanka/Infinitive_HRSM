import { DEFAULT_THEME, OrganizationTheme, parseTheme } from './organizationTheme';

// Decorative preference only: never store account IDs, company details or credentials here.
// The authenticated branding endpoint remains authoritative after sign-in.
export const SIGN_IN_THEME_STORAGE_KEY = 'ems-sign-in-theme-v1';

export function readSignInTheme(): OrganizationTheme {
  try {
    const value = window.localStorage.getItem(SIGN_IN_THEME_STORAGE_KEY);
    return value ? parseTheme(JSON.parse(value)) : { ...DEFAULT_THEME };
  } catch {
    return { ...DEFAULT_THEME };
  }
}

export function rememberSignInTheme(value: OrganizationTheme): void {
  try {
    window.localStorage.setItem(SIGN_IN_THEME_STORAGE_KEY, JSON.stringify(parseTheme(value)));
  } catch { /* Disabled storage must not prevent sign-in or saving a workspace theme. */ }
}
