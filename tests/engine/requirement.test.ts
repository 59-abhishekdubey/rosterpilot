import { describe, expect, it } from 'vitest';
import type { Holiday, Process } from '@/domain';
import { isPublicHoliday, operatesOn, requirement, shiftIncompatible } from '@/engine/requirement';

const holidays: Holiday[] = [
  { date: '2027-01-01', name: "New Year's Day" },
  { date: '2027-01-26', name: 'Republic Day' },
];

const proc365: Process = {
  id: 'P01',
  brandId: 'B01',
  name: 'CS',
  calendar: { days: [0, 1, 2, 3, 4, 5, 6], phOff: false },
  minStaff: 2,
  dayMin: { 0: 1, 5: 0 },
  dateMin: { '2027-01-10': 4, '2027-01-14': 3, '2027-01-15': 0, '2027-01-17': 0 },
  shift: 'Day',
};

const procSunOff: Process = {
  id: 'P03',
  brandId: 'B01',
  name: 'NDR',
  calendar: { days: [1, 2, 3, 4, 5, 6], phOff: true },
  minStaff: 1,
  dayMin: { 0: 5 },
  dateMin: { '2027-01-01': 4, '2027-01-03': 2 },
  shift: 'Evening',
};

describe('requirement and calendar helpers', () => {
  it('detects public holidays by ISO date', () => {
    expect(isPublicHoliday('2027-01-01', holidays)).toBe(true);
    expect(isPublicHoliday('2027-01-02', holidays)).toBe(false);
  });

  it('respects operating weekdays and phOff flag', () => {
    // 2027-01-01 is Friday & public holiday; 2027-01-03 is Sunday
    expect(operatesOn(proc365, '2027-01-01', holidays)).toBe(true);
    expect(operatesOn(proc365, '2027-01-03', holidays)).toBe(true);

    expect(operatesOn(procSunOff, '2027-01-01', holidays)).toBe(false);
    expect(operatesOn(procSunOff, '2027-01-03', holidays)).toBe(false);
    expect(operatesOn(procSunOff, '2027-01-04', holidays)).toBe(true);
  });

  it('applies precedence dateMin > dayMin > minStaff and returns 0 when closed', () => {
    // Default weekday (Mon 2027-01-04) -> minStaff = 2
    expect(requirement(proc365, '2027-01-04', holidays)).toBe(2);
    // Sunday 2027-01-03 -> dayMin[0] = 1
    expect(requirement(proc365, '2027-01-03', holidays)).toBe(1);
    // Friday 2027-01-08 -> dayMin[5] = 0 overrides minStaff = 2
    expect(requirement(proc365, '2027-01-08', holidays)).toBe(0);
    // Sunday 2027-01-10 -> dateMin[2027-01-10] = 4 overrides dayMin[0] = 1
    expect(requirement(proc365, '2027-01-10', holidays)).toBe(4);
    // Sunday 2027-01-17 -> dateMin[2027-01-17] = 0 overrides dayMin[0] = 1
    expect(requirement(proc365, '2027-01-17', holidays)).toBe(0);
    // Date override 2027-01-14 -> 3; explicit 0 on 2027-01-15 -> 0
    expect(requirement(proc365, '2027-01-14', holidays)).toBe(3);
    expect(requirement(proc365, '2027-01-15', holidays)).toBe(0);
    // Closed on PH or Sunday even if dayMin/dateMin has positive override
    expect(requirement(procSunOff, '2027-01-01', holidays)).toBe(0);
    expect(requirement(procSunOff, '2027-01-03', holidays)).toBe(0);
    // Operates when holidays list omitted
    expect(requirement(procSunOff, '2027-01-01')).toBe(4);
    // Empty calendar days -> always 0; minStaff 0 -> 0
    expect(
      requirement({ ...proc365, calendar: { days: [], phOff: false } }, '2027-01-04', holidays),
    ).toBe(0);
    expect(requirement({ ...proc365, minStaff: 0, dayMin: {}, dateMin: {} }, '2027-01-04')).toBe(0);
  });

  it('treats Night as incompatible with Day or Evening same-day, while Day + Evening is allowed', () => {
    expect(shiftIncompatible('Night', 'Day')).toBe(true);
    expect(shiftIncompatible('Evening', 'Night')).toBe(true);
    expect(shiftIncompatible('Night', 'Night')).toBe(false);
    expect(shiftIncompatible('Day', 'Evening')).toBe(false);
    expect(shiftIncompatible('Day', 'Day')).toBe(false);
  });
});
