import { cellKey, daysOf, monthSeed, mulberry32 } from '@/domain';
import type { AppState, CoverAssignment, Employee, Process, Shift } from '@/domain';
import { allocatedProcesses, indexProcesses } from './base';
import { operatesOn, requirement, shiftIncompatible } from './requirement';

/** Ranked backup candidate for a specific (process, date) gap. */
export interface BackupCandidate {
  employee: Employee;
  load: number;
  monthlyCovers: number;
  eligible: boolean;
  reasons: string[];
  sameBrand: boolean;
  samePod: boolean;
  score: number;
}

/** Count how many processes (allocated operating + covers) an employee handles on a date. */
export function dailyLoad(
  state: AppState,
  employee: Employee,
  date: string,
  procById: ReadonlyMap<string, Process> = indexProcesses(state.processes),
): number {
  const ownOperating = allocatedProcesses(employee, procById).filter((p) =>
    operatesOn(p, date, state.holidays),
  ).length;
  const coverCount = state.covers.filter(
    (c) => c.employeeId === employee.id && c.date === date,
  ).length;
  return ownOperating + coverCount;
}

/** Compute effective workers (allocated own + active covers) for a process on a date. */
export function workersOn(
  state: AppState,
  process: Process,
  date: string,
): { own: Employee[]; covers: Employee[]; total: number } {
  const empById = new Map(state.employees.map((e) => [e.id, e]));
  const own = state.employees.filter(
    (e) => e.allocations.includes(process.id) && state.roster[cellKey(e.id, date)] === 'W',
  );
  const seen = new Set(own.map((e) => e.id));
  const covers: Employee[] = [];
  for (const cov of state.covers) {
    if (cov.processId !== process.id || cov.date !== date || seen.has(cov.employeeId)) {
      continue;
    }
    if (state.roster[cellKey(cov.employeeId, date)] !== 'W') {
      continue;
    }
    const emp = empById.get(cov.employeeId);
    if (emp) {
      covers.push(emp);
      seen.add(emp.id);
    }
  }
  return { own, covers, total: own.length + covers.length };
}

function seededRotationRank(
  employees: readonly Employee[],
  month: string,
  seed: number,
): Map<string, number> {
  const sorted = [...employees].sort((a, b) => a.id.localeCompare(b.id));
  const n = sorted.length;
  const rank = new Map<string, number>();
  if (n === 0) {
    return rank;
  }
  const rng = mulberry32(monthSeed(month, seed));
  const shift = Math.floor(rng() * n);
  for (let i = 0; i < n; i++) {
    const emp = sorted[(i + shift) % n];
    if (emp) {
      rank.set(emp.id, i);
    }
  }
  return rank;
}

/** Rank available working employees who can cover a process on a given date. */
export function findBackupCandidates(
  state: AppState,
  process: Process,
  date: string,
  seed = 11,
): BackupCandidate[] {
  const brandPodId = state.brands.find((b) => b.id === process.brandId)?.podId ?? '';
  const procById = indexProcesses(state.processes);
  const rotRank = seededRotationRank(state.employees, state.month, seed);
  const monthlyCoversMap = new Map<string, number>();
  const dayCoversMap = new Map<string, CoverAssignment[]>();
  const alreadyCovering = new Set<string>();

  for (const c of state.covers) {
    if (c.date.startsWith(state.month)) {
      monthlyCoversMap.set(c.employeeId, (monthlyCoversMap.get(c.employeeId) ?? 0) + 1);
    }
    if (c.date === date) {
      const arr = dayCoversMap.get(c.employeeId);
      if (arr) {
        arr.push(c);
      } else {
        dayCoversMap.set(c.employeeId, [c]);
      }
      if (c.processId === process.id) {
        alreadyCovering.add(c.employeeId);
      }
    }
  }

  const out: BackupCandidate[] = [];
  for (const emp of state.employees) {
    if (
      emp.allocations.includes(process.id) ||
      state.roster[cellKey(emp.id, date)] !== 'W' ||
      alreadyCovering.has(emp.id)
    ) {
      continue;
    }
    if (!state.settings.allowCrossPod && emp.podId !== brandPodId) {
      continue;
    }

    const ownProcs = allocatedProcesses(emp, procById);
    const ownOp = ownProcs.filter((p) => operatesOn(p, date, state.holidays));
    const dayCovs = dayCoversMap.get(emp.id) ?? [];
    const load = ownOp.length + dayCovs.length;
    const monthlyCovers = monthlyCoversMap.get(emp.id) ?? 0;

    const shifts: Shift[] = ownOp.map((p) => p.shift);
    for (const c of dayCovs) {
      const cp = procById.get(c.processId);
      if (cp) {
        shifts.push(cp.shift);
      }
    }
    const shiftOk = !shifts.some((s) => shiftIncompatible(s, process.shift));
    const reasons: string[] = [];
    if (load >= state.settings.maxLoad) {
      reasons.push(`at max load (${load})`);
    }
    if (!shiftOk) {
      reasons.push('shift clash');
    }

    const sameBrand = ownProcs.some((q) => q.brandId === process.brandId);
    const samePod = emp.podId === brandPodId;
    const eligible = reasons.length === 0;
    // Non-overlapping tier magnitudes so preference fairness never inverts brand/pod/load tiers.
    const score =
      (eligible ? 0 : 1_000_000) +
      (sameBrand ? 0 : 100_000) +
      (samePod ? 0 : 10_000) +
      load * 100 +
      monthlyCovers;

    out.push({
      employee: emp,
      load,
      monthlyCovers,
      eligible,
      reasons,
      sameBrand,
      samePod,
      score,
    });
  }

  return out.sort(
    (a, b) =>
      Number(b.eligible) - Number(a.eligible) ||
      Number(b.sameBrand) - Number(a.sameBrand) ||
      Number(b.samePod) - Number(a.samePod) ||
      a.load - b.load ||
      a.monthlyCovers - b.monthlyCovers ||
      (rotRank.get(a.employee.id) ?? 0) - (rotRank.get(b.employee.id) ?? 0) ||
      a.employee.id.localeCompare(b.employee.id),
  );
}

/**
 * Fill uncovered operating (process, date) slots with eligible backup CoverAssignments.
 * Preserves manual covers and covers outside `targetDates`. Pure (does not mutate `state`).
 */
export function resolveCoverage(
  state: AppState,
  targetDates?: readonly string[],
  clearAuto = true,
  seed = 11,
): AppState {
  const dates = Array.from(new Set(targetDates ?? daysOf(state.month)));
  const dateSet = new Set(dates);
  const covers: CoverAssignment[] = clearAuto
    ? state.covers.filter((c) => c.origin === 'manual' || !dateSet.has(c.date))
    : [...state.covers];

  const current: AppState = { ...state, covers };

  for (const date of dates) {
    const gaps: { process: Process; miss: number }[] = [];
    for (const proc of current.processes) {
      const req = requirement(proc, date, current.holidays);
      if (req <= 0) {
        continue;
      }
      const have = workersOn(current, proc, date).total;
      if (have < req) {
        gaps.push({ process: proc, miss: req - have });
      }
    }
    gaps.sort((a, b) => b.miss - a.miss || a.process.id.localeCompare(b.process.id));

    for (const gap of gaps) {
      for (let i = 0; i < gap.miss; i++) {
        const best = findBackupCandidates(current, gap.process, date, seed).find((c) => c.eligible);
        if (!best) {
          break;
        }
        covers.push({
          employeeId: best.employee.id,
          date,
          processId: gap.process.id,
          origin: 'auto',
        });
      }
    }
  }

  return current;
}
