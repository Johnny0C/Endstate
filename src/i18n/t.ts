import { en, type StringKey } from './en';

/** Looks up a UI string and fills {placeholders}. Unknown placeholders are left visible on purpose. */
export function t(key: StringKey, vars?: Record<string, string | number>): string {
  const text: string = en[key];
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}
