import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseDateToISO, todayISO, yesterdayISO } from './utils';

describe('parseDateToISO', () => {
  it('keeps valid ISO and BR dates unchanged', () => {
    expect(parseDateToISO('2026-12-15')).toBe('2026-12-15');
    expect(parseDateToISO('15/12/2026')).toBe('2026-12-15');
  });

  it('accepts February 29 in a leap year', () => {
    expect(parseDateToISO('29/02/2028')).toBe('2028-02-29');
    expect(parseDateToISO('2028-02-29')).toBe('2028-02-29');
  });

  it.each([
    '31/02/2026',
    '2026-02-31',
    '29/02/2026',
    '2026-02-29',
    '31/04/2026',
    '2026-04-31',
    '2026-13-01',
    '01/13/2026',
    '2026-12-00'
  ])('falls back to today for impossible date %s', (value) => {
    expect(parseDateToISO(value)).toBe(todayISO());
  });
});

describe('yesterdayISO', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the previous day, crossing month and year boundaries', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1, 12));
    expect(todayISO()).toBe('2026-01-01');
    expect(yesterdayISO()).toBe('2025-12-31');
  });
});
