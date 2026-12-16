import { cellKey, daysOf, weekOf } from '@/domain';
import type { AppState, Employee, Fix, Process } from '@/domain';
import { allocatedProcesses, employeeHasWork, indexProcesses } from './base';
import { findBackupCandidates, workersOn } from './coverage';
import { requirement } from './requirement';

/** Candidate weekly-off swap within one Mon-Sun week that net-reduces coverage gaps. */
export interface SwapOption {
  employee: Employee;
  from: string;
  to: string;
  beforeGaps: number;
  afterGaps: number;
}

function gapsForEmployee(
  state: AppState,
  emp: Employee,
  dates: readonly string[],
  procById: ReadonlyMap<string, Process>,
): number {
  let gaps = 0;
  for (const d of dates) {
    for (const proc of allocatedProcesses(emp, procById)) {
      const req = requirement(proc, d, state.holidays);
      if (req > 0) {
        gaps += Math.max(0, req - workersOn(state, proc, d).total);
      }
    }
  }
  return gaps;
}

/** Find same-week weekly-off swaps for employees on `process` that net-reduce gaps on `date`. */
export function findSwapOptions(state: AppState, process: Process, date: string): SwapOption[] {
  const targetWeek = weekOf(date);
  const weekDays = daysOf(state.month).filter((d) => weekOf(d) === targetWeek);
  const procById = indexProcesses(state.processes);
  const leaveKeys = new Set(state.leaves.map((l) => cellKey(l.employeeId, l.date)));
  const coverKeys = new Set(state.covers.map((c) => cellKey(c.employeeId, c.date)));

  const out: SwapOption[] = [];
  for (const emp of state.employees) {
    if (!emp.allocations.includes(process.id)) {
      continue;
    }
    const fromKey = cellKey(emp.id, date);
    if (
      state.roster[fromKey] !== 'WO' ||
      state.locked[fromKey] ||
      leaveKeys.has(fromKey) ||
      coverKeys.has(fromKey)
    ) {
      continue;
    }

    for (const to of weekDays) {
      if (to === date) {
        continue;
      }
      const toKey = cellKey(emp.id, to);
      if (
        state.roster[toKey] !== 'W' ||
        state.locked[toKey] ||
        leaveKeys.has(toKey) ||
        coverKeys.has(toKey) ||
        !employeeHasWork(emp, to, procById, state.holidays)
      ) {
        continue;
      }

      const beforeGaps = gapsForEmployee(state, emp, [date, to], procById);
      const swappedState: AppState = {
        ...state,
        roster: { ...state.roster, [fromKey]: 'W', [toKey]: 'WO' },
      };
      const afterGaps = gapsForEmployee(swappedState, emp, [date, to], procById);
      if (afterGaps < beforeGaps) {
        out.push({ employee: emp, from: date, to, beforeGaps, afterGaps });
      }
    }
  }

  return out.sort(
    (a, b) =>
      b.beforeGaps - b.afterGaps - (a.beforeGaps - a.afterGaps) ||
      a.afterGaps - b.afterGaps ||
      a.employee.id.localeCompare(b.employee.id) ||
      a.to.localeCompare(b.to),
  );
}

/**
 * Propose ranked repair fixes (eligible backup covers, then net-reducing weekly-off swaps,
 * or a manual action hint) for an uncovered (processId, date) gap.
 */
export function suggestFixes(state: AppState, processId: string, date: string, seed = 11): Fix[] {
  const proc = state.processes.find((p) => p.id === processId);
  if (!proc) {
    return [];
  }
  const need = requirement(proc, date, state.holidays);
  if (need <= 0 || workersOn(state, proc, date).total >= need) {
    return [];
  }

  const fixes: Fix[] = [];
  const covers = findBackupCandidates(state, proc, date, seed)
    .filter((c) => c.eligible)
    .slice(0, 4);
  for (const cov of covers) {
    fixes.push({
      kind: 'cover',
      employeeId: cov.employee.id,
      processId: proc.id,
      date,
    });
  }

  const swaps = findSwapOptions(state, proc, date).slice(0, 3);
  for (const sw of swaps) {
    fixes.push({
      kind: 'swapOff',
      employeeId: sw.employee.id,
      from: sw.from,
      to: sw.to,
    });
  }

  if (fixes.length === 0) {
    fixes.push({
      kind: 'manual',
      hint: 'No automatic backup cover or weekly-off swap available; allocate additional staff, lower date minimum, or move leave.',
    });
  }

  return fixes;
}
