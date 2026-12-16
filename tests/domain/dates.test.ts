import { describe, expect, it } from 'vitest';
import {
  addDays,
  cellKey,
  dateRange,
  daysOf,
  dowOf,
  mondayIndex,
  parseCellKey,
  weekOf,
  weeksOf,
} from '@/domain/dates';

describe('UTC date helpers', () => {
  it('computes daysOf for 31-day, 30-day, leap and non-leap February months', () => {
    const jan = daysOf('2027-01');
    expect(jan).toHaveLength(31);
    expect(jan[0]).toBe('2027-01-01');
    expect(jan[30]).toBe('2027-01-31');

    expect(daysOf('2027-04')).toHaveLength(30);
    expect(daysOf('2024-02')).toHaveLength(29);
    expect(daysOf('2025-02')).toHaveLength(28);
    expect(daysOf('2000-02')).toHaveLength(29);
    expect(daysOf('1900-02')).toHaveLength(28);
  });

  it('computes dowOf (0=Sun..6=Sat) and mondayIndex (0=Mon..6=Sun) in UTC', () => {
    // 2027-01-01 is a Friday
    expect(dowOf('2027-01-01')).toBe(5);
    expect(mondayIndex('2027-01-01')).toBe(4);
    // 2027-01-03 is a Sunday
    expect(dowOf('2027-01-03')).toBe(0);
    expect(mondayIndex('2027-01-03')).toBe(6);
    // 2027-01-04 is a Monday
    expect(dowOf('2027-01-04')).toBe(1);
    expect(mondayIndex('2027-01-04')).toBe(0);
  });

  it('computes Monday-based weekOf across month and year boundaries', () => {
    expect(weekOf('2027-01-01')).toBe('2026-12-28');
    expect(weekOf('2027-01-03')).toBe('2026-12-28');
    expect(weekOf('2027-01-04')).toBe('2027-01-04');
    expect(weekOf('2027-01-31')).toBe('2027-01-25');
  });

  it('groups month days into Monday-based weeks including partial edges', () => {
    const janWeeks = weeksOf(daysOf('2027-01'));
    expect(janWeeks).toHaveLength(5);
    expect(janWeeks[0]).toEqual(['2027-01-01', '2027-01-02', '2027-01-03']);
    expect(janWeeks[1]).toHaveLength(7);
    expect(janWeeks[4]).toEqual([
      '2027-01-25',
      '2027-01-26',
      '2027-01-27',
      '2027-01-28',
      '2027-01-29',
      '2027-01-30',
      '2027-01-31',
    ]);
  });

  it('computes addDays and inclusive dateRange across month boundaries', () => {
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(dateRange('2027-01-30', '2027-02-02')).toEqual([
      '2027-01-30',
      '2027-01-31',
      '2027-02-01',
      '2027-02-02',
    ]);
  });

  it('formats and parses roster cell keys and rejects invalid dates/keys', () => {
    const key = cellKey('E01', '2027-01-14');
    expect(key).toBe('E01|2027-01-14');
    expect(parseCellKey(key)).toEqual({ employeeId: 'E01', date: '2027-01-14' });
    expect(() => parseCellKey('E01|')).toThrow();
    expect(() => parseCellKey('E01|2027-02-30')).toThrow();
    expect(() => dowOf('2027-02-30')).toThrow();
  });
});
