import { describe, expect, it } from 'vitest';
import { buildWindowDays, formatDateParts } from './dates';

describe('date utilities', () => {
  it('builds an 8-day rolling window crossing year boundary', () => {
    const days = buildWindowDays('2026-12-30', 8);
    expect(days).toHaveLength(8);
    expect(days[0]).toBe('2026-12-30');
    expect(days[1]).toBe('2026-12-31');
    expect(days[2]).toBe('2027-01-01');
    expect(days[7]).toBe('2027-01-06');
  });

  it('formats ISO calendar date without timezone shift', () => {
    const formatted = formatDateParts('2026-12-30', { weekday: 'short', day: 'numeric', month: 'short' });
    expect(formatted).toContain('30');
    expect(formatted).toContain('Dec');
  });
});
