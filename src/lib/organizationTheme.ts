/** Shared, deterministic theme validation and colour generation. No browser dependencies. */
export const THEME_PRESETS = [
  { id: 'orange', name: 'Warm Orange', color: '#F97316', description: 'The original workspace' },
  { id: 'blue', name: 'Ocean Blue', color: '#2563EB', description: 'Clear and professional' },
  { id: 'emerald', name: 'Emerald', color: '#059669', description: 'Fresh and balanced' },
  { id: 'violet', name: 'Violet', color: '#7C3AED', description: 'Bold and distinctive' },
  { id: 'slate', name: 'Slate', color: '#475569', description: 'Quiet and understated' },
] as const;

export type ThemePreset = typeof THEME_PRESETS[number]['id'] | 'custom';
export interface OrganizationTheme { version: 1; preset: ThemePreset; primaryColor: string }
export interface OrganizationBranding {
  organizationId: string;
  name: string;
  logoUrl: string;
  theme: OrganizationTheme;
  canManage: boolean;
}
export const DEFAULT_THEME: OrganizationTheme = { version: 1, preset: 'orange', primaryColor: '#F97316' };
export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function parseTheme(value: unknown): OrganizationTheme {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Choose a theme.');
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some(key => !['version', 'preset', 'primaryColor'].includes(key))) throw new Error('Unexpected theme field.');
  if (input.version !== 1) throw new Error('Unsupported theme version.');
  const preset = THEME_PRESETS.find(item => item.id === input.preset);
  if (!preset && input.preset !== 'custom') throw new Error('Choose a valid preset.');
  if (typeof input.primaryColor !== 'string' || !HEX_COLOR.test(input.primaryColor)) throw new Error('Enter a six-digit HEX colour, such as #2563EB.');
  return { version: 1, preset: input.preset as ThemePreset, primaryColor: preset?.color || input.primaryColor.toUpperCase() };
}

export function resolveTheme(value: unknown): OrganizationTheme {
  try { return parseTheme(value); } catch { return { ...DEFAULT_THEME }; }
}

function channels(hex: string): number[] {
  return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
}
function mix(hex: string, target: string, amount: number): string {
  const other = channels(target);
  return '#' + channels(hex).map((value, index) => Math.round(value + (other[index] - value) * amount).toString(16).padStart(2, '0')).join('').toUpperCase();
}
function luminance(hex: string): number {
  const values = channels(hex).map(value => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
}
export function contrastRatio(a: string, b: string): number {
  const first = luminance(a), second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}
function readableText(background: string): string {
  return contrastRatio(background, '#FFFFFF') >= contrastRatio(background, '#000000') ? '#FFFFFF' : '#000000';
}
function readableBrand(hex: string, background = '#FFFFFF'): string {
  let result = hex;
  for (let i = 0; i < 30 && contrastRatio(result, background) < 4.5; i++) result = mix(result, '#000000', 0.1);
  return result;
}

export function themeVariables(input: OrganizationTheme): Record<string, string> {
  const theme = resolveTheme(input);
  const original = theme.preset === 'orange';
  const primary = theme.primaryColor;
  const shades: Record<number, string> = original ? {
    50: '#FFF7ED', 100: '#FFEDD5', 200: '#FED7AA', 300: '#FDBA74', 400: '#FB923C',
    500: '#F97316', 600: '#EA580C', 700: '#C2410C', 800: '#9A3412', 900: '#7C2D12',
  } : {
    50: mix(primary, '#FFFFFF', 0.96), 100: mix(primary, '#FFFFFF', 0.90),
    200: mix(primary, '#FFFFFF', 0.76), 300: mix(primary, '#FFFFFF', 0.55),
    400: mix(primary, '#FFFFFF', 0.24), 500: primary,
    600: mix(primary, '#000000', 0.14), 700: mix(primary, '#000000', 0.30),
    800: mix(primary, '#000000', 0.52), 900: mix(primary, '#000000', 0.70),
  };
  if (!original) {
    shades[800] = readableBrand(shades[800], shades[100]);
    shades[900] = readableBrand(shades[900], shades[50]);
  }
  const vars: Record<string, string> = {
    '--primary': primary, '--primary-hover': shades[600], '--primary-pressed': shades[700],
    '--primary-light': shades[100], '--primary-pale': shades[50], '--primary-pale-border': shades[200],
    '--chart-light': shades[300], '--page-bg': original ? '#FFFBF7' : mix(primary, '#FFFFFF', 0.985),
    '--card-bg': '#FFFFFF', '--text-primary': '#0F172A', '--text-secondary': '#64748B',
    '--nav-inactive': shades[900], '--nav-active': shades[800],
    '--on-primary': original ? '#0B1220' : readableText(primary),
    '--on-primary-hover': readableText(shades[600]), '--on-primary-pressed': readableText(shades[700]),
    '--brand-link': readableBrand(primary),
    '--border': original ? '#F0E4D6' : mix(primary, '#FFFFFF', 0.86),
    '--divider': original ? '#F7EFE5' : mix(primary, '#FFFFFF', 0.94),
    '--nav-hover-bg': original ? '#FFF1E0' : mix(primary, '#FFFFFF', 0.93),
  };
  Object.entries(shades).forEach(([shade, color]) => {
    vars[`--brand-${shade}`] = channels(color).join(' ');
    vars[`--on-brand-${shade}`] = readableText(color);
  });
  ['page-bg', 'border', 'divider', 'nav-hover-bg'].forEach(name => { vars[`--${name}-rgb`] = channels(vars[`--${name}`]).join(' '); });
  vars['--on-primary-rgb'] = channels(vars['--on-primary']).join(' ');
  return vars;
}
