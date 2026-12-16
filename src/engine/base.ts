import { cellKey, daysOf } from '@/domain';
import type { AppState, Employee, Holiday, Process, Status } from '@/domain';
import { isPublicHoliday, operatesOn } from './requirement';

/** Build a fast process lookup map by id. */
export function indexProcesses(processes: readonly Process[]): Map<string, Process> {
  return new Map(processes.map((p) => [p.id, p]));
}

/** Return the list of valid Process records allocated to an employee. */
export function allocatedProcesses(
  employee: Employee,
  procById: ReadonlyMap<string, Process>,
): Process[] {
  const out: Process[] = [];
  for (const pid of employee.allocations) {
    const proc = procById.get(pid);
    if (proc) {
      out.push(proc);
    }
  }
  return out;
}

/** Return true if any process allocated to the employee operates on the given date. */
export function employeeHasWork(
  employee: Employee,
  date: string,
  procById: ReadonlyMap<string, Process>,
  holidays: readonly Holiday[],
): boolean {
  return allocatedProcesses(employee, procById).some((p) => operatesOn(p, date, holidays));
}

/**
 * Derive the base roster for the month (or a target date subset) from process calendars,
 * public holidays, approved leaves/comp-offs, and existing locked manual cells.
 * Pure: returns a new Roster map without mutating `state`.
 */
export function deriveBaseSchedule(
  state: AppState,
  targetDates?: readonly string[],
): Record<string, Status> {
  const dates = targetDates ?? daysOf(state.month);
  const procById = indexProcesses(state.processes);
  const leaveByKey = new Map<string, 'L' | 'CO'>();
  for (const leave of state.leaves) {
    leaveByKey.set(cellKey(leave.employeeId, leave.date), leave.type);
  }

  const nextRoster: Record<string, Status> = { ...state.roster };
  for (const emp of state.employees) {
    for (const date of dates) {
      const key = cellKey(emp.id, date);
      const leaveType = leaveByKey.get(key);
      if (leaveType) {
        // Approved L/CO leaves always win, even over locked manual edits.
        nextRoster[key] = leaveType;
        continue;
      }
      if (state.locked[key] && nextRoster[key] !== undefined) {
        continue;
      }
      if (employeeHasWork(emp, date, procById, state.holidays)) {
        nextRoster[key] = 'W';
      } else {
        nextRoster[key] = isPublicHoliday(date, state.holidays) ? 'PH' : 'WO';
      }
    }
  }

  return nextRoster;
}
