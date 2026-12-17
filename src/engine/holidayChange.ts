import { cellKey, daysOf } from '@/domain';
import type { AppState, Holiday } from '@/domain';
import { deriveBaseSchedule } from './base';
import type { ChangeOptions, ChangeResult } from './change';
import { finalizeChange } from './changeDiff';
import { operatesOn } from './requirement';
import { validate } from './validate';

/**
 * Add, edit, or remove a public holiday via engine change logic without rebuilding the month,
 * updating derived PH/W cells on in-month non-locked, non-leave dates and returning issue diffs.
 */
export function applyHolidayChange(
  state: AppState,
  oldDate: string | null,
  nextHoliday: Holiday | null,
  options: ChangeOptions = {},
): ChangeResult {
  const beforeIssues = validate(state);
  const monthSet = new Set(daysOf(state.month));

  const affectedSet = new Set<string>();
  if (oldDate && monthSet.has(oldDate)) affectedSet.add(oldDate);
  if (nextHoliday && monthSet.has(nextHoliday.date)) affectedSet.add(nextHoliday.date);
  const affectedDates = Array.from(affectedSet);

  const holidays = state.holidays.filter(
    (h) => h.date !== oldDate && (nextHoliday ? h.date !== nextHoliday.date : true),
  );
  if (nextHoliday) {
    holidays.push(nextHoliday);
    holidays.sort((a, b) => a.date.localeCompare(b.date));
  }

  const tempState: AppState = { ...state, holidays };
  const derivedAffected =
    affectedDates.length > 0 ? deriveBaseSchedule(tempState, affectedDates) : {};
  const nextRoster = { ...state.roster };
  const leaveKeys = new Set(state.leaves.map((l) => cellKey(l.employeeId, l.date)));

  for (const emp of state.employees) {
    for (const d of affectedDates) {
      const k = cellKey(emp.id, d);
      if (leaveKeys.has(k) || state.locked[k]) continue;
      if (state.roster[k] === 'WO' && derivedAffected[k] === 'W') continue;
      const val = derivedAffected[k];
      if (val) nextRoster[k] = val;
    }
  }

  const procById = new Map(tempState.processes.map((p) => [p.id, p]));
  const covers = state.covers.filter((c) => {
    if (c.origin !== 'auto' || !affectedSet.has(c.date)) return true;
    if (nextRoster[cellKey(c.employeeId, c.date)] !== 'W') return false;
    const proc = procById.get(c.processId);
    return proc !== undefined && operatesOn(proc, c.date, tempState.holidays);
  });

  const updated: AppState = {
    ...tempState,
    roster: nextRoster,
    covers,
    status: 'Draft',
    publishOverrideConfirmed: false,
  };
  return finalizeChange(beforeIssues, updated, affectedDates, options);
}
