import { dowOf } from '@/domain';
import type { Holiday, Process, Shift } from '@/domain';

/** Return true if the given ISO date is a configured public holiday. */
export function isPublicHoliday(date: string, holidays: readonly Holiday[]): boolean {
  return holidays.some((h) => h.date === date);
}

/** Return true if a process's operating calendar includes the given date. */
export function operatesOn(
  process: Process,
  date: string,
  holidays: readonly Holiday[] = [],
): boolean {
  if (!process.calendar.days.includes(dowOf(date))) {
    return false;
  }
  if (process.calendar.phOff && isPublicHoliday(date, holidays)) {
    return false;
  }
  return true;
}

/**
 * Resolve minimum staff required for a process on a date.
 * Precedence: dateMin > dayMin > minStaff; returns 0 when the process does not operate.
 */
export function requirement(
  process: Process,
  date: string,
  holidays: readonly Holiday[] = [],
): number {
  if (!operatesOn(process, date, holidays)) {
    return 0;
  }
  const dateOverride = process.dateMin[date];
  if (dateOverride !== undefined) {
    return dateOverride;
  }
  const dayOverride = process.dayMin[dowOf(date)];
  if (dayOverride !== undefined) {
    return dayOverride;
  }
  return process.minStaff;
}

/**
 * Return true if two shifts cannot be worked by one employee on the same day.
 * Night cannot share a day with Day or Evening; Day + Evening is allowed.
 */
export function shiftIncompatible(a: Shift, b: Shift): boolean {
  return a !== b && (a === 'Night' || b === 'Night');
}
