import { cellKey, daysOf, dowOf, mondayIndex, monthSeed, mulberry32, weeksOf } from '@/domain';
import type { AppState, Employee, Process, Status } from '@/domain';
import { allocatedProcesses, indexProcesses } from './base';
import { isPublicHoliday, operatesOn, requirement } from './requirement';

interface OffContext {
  state: AppState;
  roster: Record<string, Status>;
  empProcs: ReadonlyMap<string, readonly Process[]>;
  procEmps: ReadonlyMap<string, readonly Employee[]>;
  podEmps: ReadonlyMap<string, readonly Employee[]>;
  manualCovers: ReadonlySet<string>;
  coverCount: ReadonlyMap<string, number>;
  holidayDates: ReadonlySet<string>;
}

function buildOffContext(state: AppState, roster: Record<string, Status>): OffContext {
  const procById = indexProcesses(state.processes);
  const empProcs = new Map<string, Process[]>();
  const procEmps = new Map<string, Employee[]>(state.processes.map((p) => [p.id, []]));
  const podEmps = new Map<string, Employee[]>();

  for (const emp of state.employees) {
    const procs = allocatedProcesses(emp, procById);
    empProcs.set(emp.id, procs);
    for (const proc of procs) {
      procEmps.get(proc.id)?.push(emp);
    }
    const list = podEmps.get(emp.podId);
    if (list) {
      list.push(emp);
    } else {
      podEmps.set(emp.podId, [emp]);
    }
  }

  const manualCovers = new Set<string>();
  const coverCount = new Map<string, number>();
  for (const c of state.covers) {
    if (!c.date.startsWith(state.month)) {
      continue;
    }
    coverCount.set(c.employeeId, (coverCount.get(c.employeeId) ?? 0) + 1);
    if (c.origin === 'manual') {
      manualCovers.add(cellKey(c.employeeId, c.date));
    }
  }

  const holidayDates = new Set(state.holidays.map((h) => h.date));

  return { state, roster, empProcs, procEmps, podEmps, manualCovers, coverCount, holidayDates };
}

function scoreOffCandidate(
  ctx: OffContext,
  emp: Employee,
  date: string,
  prevOffIdx: number | undefined,
): number {
  let score = 0;
  const { state, roster } = ctx;

  for (const proc of ctx.empProcs.get(emp.id) ?? []) {
    if (!operatesOn(proc, date, state.holidays)) {
      continue;
    }
    const req = requirement(proc, date, state.holidays);
    const workingOthers = (ctx.procEmps.get(proc.id) ?? []).filter(
      (o) => o.id !== emp.id && roster[cellKey(o.id, date)] === 'W',
    ).length;
    score += Math.max(0, req - workingOthers) * 100 - (workingOthers - req) * 3;
  }

  if (ctx.manualCovers.has(cellKey(emp.id, date))) {
    // Avoid turning a manual cover assignment into a broken cover unless no other day exists.
    score += 500;
  }

  if (emp.preferredOffDays.includes(dowOf(date))) {
    score -= 25;
  }

  const podMatesOff = (ctx.podEmps.get(emp.podId) ?? []).filter(
    (o) => o.id !== emp.id && roster[cellKey(o.id, date)] === 'WO',
  ).length;
  score += podMatesOff * 4;

  if (prevOffIdx !== undefined) {
    const df = mondayIndex(date) - prevOffIdx;
    if (df <= 0) {
      score -= df === 0 ? 12 : df === -1 ? 6 : 3;
    } else {
      score += df * 14;
    }
  }

  return score;
}

function fairnessScore(ctx: OffContext, empId: string, elapsedDays: readonly string[]): number {
  let phWorked = 0;
  for (const d of elapsedDays) {
    if (ctx.holidayDates.has(d) && ctx.roster[cellKey(empId, d)] === 'W') {
      phWorked++;
    }
  }
  return phWorked + (ctx.coverCount.get(empId) ?? 0);
}

function rotatedIndexMap(sorted: readonly Employee[], offset: number): Map<string, number> {
  const rank = new Map<string, number>();
  const n = sorted.length;
  if (n === 0) {
    return rank;
  }
  const shift = ((offset % n) + n) % n;
  for (let i = 0; i < n; i++) {
    const emp = sorted[(i + shift) % n];
    if (emp) {
      rank.set(emp.id, i);
    }
  }
  return rank;
}

/**
 * Place weekly offs ('WO') across Mon-Sun weeks using prorated quotas and coverage-aware scoring.
 * Uses monthly PH/cover fairness plus month-seeded rotation to break ties fairly across staff.
 * Never overwrites locked cells or approved leaves/comp-offs (CO does not consume WO quota).
 */
export function placeWeeklyOffs(
  state: AppState,
  baseRoster: Readonly<Record<string, Status>>,
  seed = 11,
): Record<string, Status> {
  const nextRoster: Record<string, Status> = { ...baseRoster };
  const ctx = buildOffContext(state, nextRoster);
  const days = daysOf(state.month);
  const weeks = weeksOf(days);
  const sorted = [...state.employees].sort((a, b) => a.id.localeCompare(b.id));
  const rng = mulberry32(monthSeed(state.month, seed));
  const baseOffset = sorted.length > 0 ? Math.floor(rng() * sorted.length) : 0;
  const prevOff = new Map<string, number>();
  const elapsedDays: string[] = [];

  for (let wIdx = 0; wIdx < weeks.length; wIdx++) {
    const wk = weeks[wIdx] ?? [];
    const rotRank = rotatedIndexMap(sorted, baseOffset + wIdx);
    const order = [...sorted].sort((a, b) => {
      const fairDiff =
        fairnessScore(ctx, b.id, elapsedDays) - fairnessScore(ctx, a.id, elapsedDays);
      if (fairDiff !== 0) {
        return fairDiff;
      }
      return (rotRank.get(a.id) ?? 0) - (rotRank.get(b.id) ?? 0);
    });

    for (const emp of order) {
      const quota = Math.round((wk.length * emp.weeklyOffs) / 7);
      const haveWo = wk.filter((d) => nextRoster[cellKey(emp.id, d)] === 'WO').length;
      const empLoad = fairnessScore(ctx, emp.id, elapsedDays);

      for (let i = haveWo; i < quota; i++) {
        let bestDate: string | null = null;
        let bestScore = Infinity;
        let bestIsHol = false;

        for (const date of wk) {
          const key = cellKey(emp.id, date);
          if (nextRoster[key] !== 'W' || state.locked[key]) {
            continue;
          }
          const score = scoreOffCandidate(ctx, emp, date, prevOff.get(emp.id));
          const holTie = empLoad > 0 && isPublicHoliday(date, state.holidays);
          if (score < bestScore || (score === bestScore && holTie && !bestIsHol)) {
            bestScore = score;
            bestDate = date;
            bestIsHol = holTie;
          }
        }

        if (bestDate !== null) {
          nextRoster[cellKey(emp.id, bestDate)] = 'WO';
        }
      }

      const lastOff = wk.filter((d) => nextRoster[cellKey(emp.id, d)] === 'WO').pop();
      if (lastOff !== undefined) {
        prevOff.set(emp.id, mondayIndex(lastOff));
      }
    }

    elapsedDays.push(...wk);
  }

  return nextRoster;
}
