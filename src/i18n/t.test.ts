import { describe, expect, it } from 'vitest';
import { en } from './en';
import { t } from './t';

describe('t', () => {
  it('returns the English string', () => {
    expect(t('about.title')).toBe('About');
  });
  it('fills placeholders', () => {
    expect(t('app.version', { version: '1.2.3' })).toBe('Version 1.2.3');
  });
  it('leaves unknown placeholders visible', () => {
    expect(t('app.version', { other: 'x' })).toBe('Version {version}');
  });
  it('has no empty strings', () => {
    expect(Object.entries(en).filter(([, v]) => v.trim() === '')).toEqual([]);
  });
});
