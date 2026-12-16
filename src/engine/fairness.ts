import { cellKey, daysOf, dowOf } from '@/domain';
import type { AppState, Issue } from '@/domain';
import { allocatedProcesses, indexProcesses } from './base';
import { operatesOn } from './requirement';
import { validate } from './validate';

/** Per-employee fairness totals for a month. */
export interface EmployeeFairness {
  employeeId: string;
  name: string;
  podId: string;
  holidayWork: number;
  backupCovers: number;
  weekendOffs: number;
}

/** Monthly fairness summary across employees (lower spread is fairer). */
export interface FairnessReport {
  employees: EmployeeFairness[];
  holidayWorkSpread: number;
  backupCoverSpread: number;
  weekendOffSpread: number;
}

const WEIGHT_MANDATORY = 100_000;
const WEIGHT_RULE = 1_000;
const WEIGHT_PREF = 20;

function spread(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return max - min;
}

/** Compute per-employee holiday work, backup cover duty, and weekend offs plus spreads. */
export function computeFairnessReport(state: AppState): FairnessReport {
  const days = daysOf(state.month);
  const weekendDates = new Set(
    days.filter((d) => {
      const dow = dowOf(d);
      return dow === 0 || dow === 6;
    }),
  );
  const holidaySet = new Set(state.holidays.map((h) => h.date));
  const coverCounts = new Map<string, number>();

  for (const cov of state.covers) {
    if (cov.date.startsWith(state.month)) {
      coverCounts.set(cov.employeeId, (coverCounts.get(cov.employeeId) ?? 0) + 1);
    }
  }

  const employees: EmployeeFairness[] = state.employees.map((emp) => {
    let holidayWork = 0;
    let weekendOffs = 0;
    for (const d of days) {
      const status = state.roster[cellKey(emp.id, d)];
      if (holidaySet.has(d) && status === 'W') {
        holidayWork++;
      }
      if (weekendDates.has(d) && status === 'WO') {
        weekendOffs++;
      }
    }
    return {
      employeeId: emp.id,
      name: emp.name,
      podId: emp.podId,
      holidayWork,
      backupCovers: coverCounts.get(emp.id) ?? 0,
      weekendOffs,
    };
  });

  return {
    employees,
    holidayWorkSpread: spread(employees.map((e) => e.holidayWork)),
    backupCoverSpread: spread(employees.map((e) => e.backupCovers)),
    weekendOffSpread: spread(employees.map((e) => e.weekendOffs)),
  };
}

/**
 * Sum total mandatory deficit across issues: each uncovered (process, date) slot counts by
 * (need - have) so widening or deepening an existing Coverage issue is always strictly worse.
 */
export function mandatoryPenalty(issues: readonly Issue[]): number {
  let total = 0;
  for (const iss of issues) {
    if (iss.severity !== 'mandatory') {
      continue;
    }
    if (iss.category === 'Coverage' && iss.dates?.length) {
      for (const g of iss.dates) {
        total += Math.max(1, g.need - g.have);
      }
    } else {
      total += 1;
    }
  }
  return total;
}

function countNonPreferredOffDays(state: AppState): number {
  const days = daysOf(state.month);
  const dowByDate = new Map(days.map((d) => [d, dowOf(d)]));
  const procById = indexProcesses(state.processes);
  let count = 0;
  for (const emp of state.employees) {
    if (emp.preferredOffDays.length === 0) continue;
    const procs = allocatedProcesses(emp, procById);
    for (const d of days) {
      if (
        state.roster[cellKey(emp.id, d)] === 'WO' &&
        !emp.preferredOffDays.includes(dowByDate.get(d) ?? 0) &&
        procs.some((p) => operatesOn(p, d, state.holidays))
      ) {
        count++;
      }
    }
  }
  return count;
}

/**
 * Compute scalar objective W_m * mandatory + W_r * rule + W_p * preference + fairnessSpread.
 * Lower is better; mandatory always strictly dominates rule and preference tiers.
 */
export function scoreRoster(state: AppState, issues: readonly Issue[] = validate(state)): number {
  const mandatory = mandatoryPenalty(issues);
  let rule = 0;
  for (const issue of issues) {
    if (issue.severity === 'rule') rule++;
  }
  const preferenceDays = countNonPreferredOffDays(state);
  const fair = computeFairnessReport(state);
  const cappedFairness = Math.min(WEIGHT_PREF - 1, fair.backupCoverSpread + fair.holidayWorkSpread);
  return (
    WEIGHT_MANDATORY * mandatory +
    WEIGHT_RULE * rule +
    WEIGHT_PREF * preferenceDays +
    cappedFairness
  );
}
