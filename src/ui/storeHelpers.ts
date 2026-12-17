import type { AppState, Operation } from '@/domain';
import { applyBatchChanges, applyHolidayChange } from '@/engine';
import type { ImpactSummary } from './storeTypes';

/** Apply a sequence of Operations via engine batch diffing and return an ImpactSummary. */
export function runOperationsBatch(
  initialApp: AppState,
  ops: readonly Operation[],
  title: string,
): { next: AppState; impact: ImpactSummary } {
  const res = applyBatchChanges(initialApp, ops);
  return {
    next: res.next,
    impact: {
      title,
      newIssues: res.newIssues,
      resolved: res.resolved,
      affectedDates: res.affectedDates,
    },
  };
}

/** Build Operations to replace or update an existing leave/comp-off entry. */
export function buildLeaveEditOps(
  oldEmployeeId: string,
  oldDate: string,
  employeeId: string,
  date: string,
  type: 'L' | 'CO',
): Operation[] {
  return oldEmployeeId === employeeId && oldDate === date
    ? [{ kind: 'AddLeave', employeeId, date, type }]
    : [
        { kind: 'RemoveLeave', employeeId: oldEmployeeId, date: oldDate },
        { kind: 'AddLeave', employeeId, date, type },
      ];
}

/** Apply a holiday add/edit/delete via the engine and format its ImpactSummary. */
export function runHolidayUpdate(
  app: AppState,
  oldDate: string | null,
  nextHoliday: { date: string; name: string } | null,
): { next: AppState; impact: ImpactSummary; toast: string } {
  const existingName = oldDate ? app.holidays.find((h) => h.date === oldDate)?.name : undefined;
  const res = applyHolidayChange(app, oldDate, nextHoliday);
  const label = nextHoliday ? nextHoliday.name : (existingName ?? oldDate ?? '');
  const verb = !nextHoliday ? 'removed' : oldDate ? 'updated' : 'added';
  return {
    next: res.next,
    impact: {
      title: `Holiday ${verb} · ${label}`,
      newIssues: res.newIssues,
      resolved: res.resolved,
      affectedDates: res.affectedDates,
    },
    toast: `Holiday ${verb}`,
  };
}
