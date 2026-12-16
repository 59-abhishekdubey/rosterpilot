import { cellKey } from '@/domain';
import type { AppState, Employee, Process, Status } from '@/domain';
import { employeeHasWork } from './base';
import { resolveCoverage } from './coverage';

export interface StreakScan {
  violations: number;
  excessDays: number;
  firstStart: string | null;
  firstOverflow: string | null;
}

/** Scan an employee's month roster for consecutive working streaks above `maxConsecutive`. */
export function scanEmployeeStreaks(
  empId: string,
  roster: Readonly<Record<string, Status>>,
  days: readonly string[],
  maxConsecutive: number,
  partialFirst: boolean,
  initialCarry = 0,
): StreakScan {
  const firstDay = days[0];
  let violations = 0;
  let excessDays = 0;
  let firstStart: string | null = null;
  let firstOverflow: string | null = null;
  let run = Math.max(0, initialCarry);
  let streakStart = run > 0 ? (firstDay ?? '') : '';
  let isLeading = run === 0;
  let streakReported = false;

  for (const d of days) {
    if (roster[cellKey(empId, d)] === 'W') {
      if (run === 0) streakStart = d;
      run++;
      const exempt = isLeading && partialFirst && streakStart === firstDay;
      if (!exempt && run > maxConsecutive) {
        if (!streakReported) {
          streakReported = true;
          violations++;
          if (firstOverflow === null) {
            firstStart = streakStart;
            firstOverflow = d;
          }
        }
        excessDays += run - maxConsecutive;
      }
    } else {
      run = 0;
      isLeading = false;
      streakReported = false;
    }
  }

  return { violations, excessDays, firstStart, firstOverflow };
}

/** Fast O(days) employee penalty combining streak overflows and preference mismatches. */
export function employeeLocalCost(
  emp: Employee,
  roster: Readonly<Record<string, Status>>,
  days: readonly string[],
  maxConsecutive: number,
  partialFirst: boolean,
  dowByDate: ReadonlyMap<string, number>,
  empHasWorkSet: ReadonlySet<string>,
  initialCarry = 0,
): number {
  const scan = scanEmployeeStreaks(
    emp.id,
    roster,
    days,
    maxConsecutive,
    partialFirst,
    initialCarry,
  );
  let prefMismatch = 0;
  if (emp.preferredOffDays.length > 0) {
    for (const d of days) {
      if (
        roster[cellKey(emp.id, d)] === 'WO' &&
        empHasWorkSet.has(d) &&
        !emp.preferredOffDays.includes(dowByDate.get(d) ?? 0)
      ) {
        prefMismatch++;
      }
    }
  }
  return scan.violations * 10_000 + scan.excessDays * 100 + prefMismatch;
}

export function canUseAsOffSource(
  emp: Employee,
  d: string,
  roster: Readonly<Record<string, Status>>,
  state: AppState,
  procById: ReadonlyMap<string, Process>,
  leaveKeys: ReadonlySet<string>,
  holidaySet: ReadonlySet<string>,
): boolean {
  const k = cellKey(emp.id, d);
  return (
    roster[k] === 'WO' &&
    !state.locked[k] &&
    !leaveKeys.has(k) &&
    !holidaySet.has(d) &&
    employeeHasWork(emp, d, procById, state.holidays)
  );
}

export function canUseAsOffTarget(
  emp: Employee,
  d: string,
  roster: Readonly<Record<string, Status>>,
  state: AppState,
  procById: ReadonlyMap<string, Process>,
  leaveKeys: ReadonlySet<string>,
  manualCovDates: ReadonlySet<string>,
): boolean {
  const k = cellKey(emp.id, d);
  return (
    roster[k] === 'W' &&
    !state.locked[k] &&
    !leaveKeys.has(k) &&
    !manualCovDates.has(d) &&
    employeeHasWork(emp, d, procById, state.holidays)
  );
}

export function manualCoverDatesFor(state: AppState, empId: string): Set<string> {
  return new Set(
    state.covers.filter((c) => c.origin === 'manual' && c.employeeId === empId).map((c) => c.date),
  );
}

/** Pull unlocked WOs earlier across weeks to break consecutive working streaks. */
export function buildChainedStreakFix(
  state: AppState,
  emp: Employee,
  weeks: readonly string[][],
  days: readonly string[],
  partialFirst: boolean,
  procById: ReadonlyMap<string, Process>,
  leaveKeys: ReadonlySet<string>,
  holidaySet: ReadonlySet<string>,
  seed: number,
): AppState | null {
  const nextRoster: Record<string, Status> = { ...state.roster };
  const manualCovDates = manualCoverDatesFor(state, emp.id);
  const changedDates: string[] = [];

  const initialCarry = Math.max(0, state.carryOverStreaks?.[emp.id] ?? 0);

  for (let pass = 0; pass < weeks.length; pass++) {
    const scan = scanEmployeeStreaks(
      emp.id,
      nextRoster,
      days,
      state.settings.maxConsecutive,
      partialFirst,
      initialCarry,
    );
    if (scan.firstOverflow === null || scan.firstStart === null) break;
    const overflowDate = scan.firstOverflow;
    const streakStart = scan.firstStart;
    const wkIdx = weeks.findIndex((wk) => wk.includes(overflowDate));
    let swapped = false;

    for (const wi of [wkIdx, wkIdx + 1]) {
      const wk = weeks[wi];
      if (!wk) continue;
      const offs = wk.filter(
        (d) =>
          d > overflowDate &&
          canUseAsOffSource(emp, d, nextRoster, state, procById, leaveKeys, holidaySet),
      );
      const works = wk
        .filter(
          (d) =>
            d <= overflowDate &&
            d >= streakStart &&
            canUseAsOffTarget(emp, d, nextRoster, state, procById, leaveKeys, manualCovDates),
        )
        .sort((a, b) => b.localeCompare(a));

      if (offs[0] && works[0]) {
        nextRoster[cellKey(emp.id, offs[0])] = 'W';
        nextRoster[cellKey(emp.id, works[0])] = 'WO';
        changedDates.push(offs[0], works[0]);
        swapped = true;
        break;
      }
    }
    if (!swapped) break;
  }

  return changedDates.length > 0
    ? resolveCoverage({ ...state, roster: nextRoster }, changedDates, true, seed)
    : null;
}

/** Push unlocked WOs forward across weeks when backward pull is blocked by coverage/PH. */
export function buildForwardStreakFix(
  state: AppState,
  emp: Employee,
  weeks: readonly string[][],
  days: readonly string[],
  partialFirst: boolean,
  procById: ReadonlyMap<string, Process>,
  leaveKeys: ReadonlySet<string>,
  holidaySet: ReadonlySet<string>,
  seed: number,
): AppState | null {
  const nextRoster: Record<string, Status> = { ...state.roster };
  const manualCovDates = manualCoverDatesFor(state, emp.id);
  const changedDates: string[] = [];

  const initialCarry = Math.max(0, state.carryOverStreaks?.[emp.id] ?? 0);

  for (let pass = 0; pass < weeks.length; pass++) {
    const scan = scanEmployeeStreaks(
      emp.id,
      nextRoster,
      days,
      state.settings.maxConsecutive,
      partialFirst,
      initialCarry,
    );
    if (scan.firstOverflow === null || scan.firstStart === null) break;
    const prevOffIdx = days.indexOf(scan.firstStart) - 1;
    if (prevOffIdx < 0) break;
    const prevOffDate = days[prevOffIdx]!;
    const wk = weeks.find((w) => w.includes(prevOffDate));
    if (
      !wk ||
      !canUseAsOffSource(emp, prevOffDate, nextRoster, state, procById, leaveKeys, holidaySet)
    ) {
      break;
    }
    const targets = wk.filter(
      (d) =>
        d > prevOffDate &&
        d <= scan.firstOverflow! &&
        canUseAsOffTarget(emp, d, nextRoster, state, procById, leaveKeys, manualCovDates),
    );
    const to = targets[Math.min(1, targets.length - 1)] ?? targets[0];
    if (!to) break;
    nextRoster[cellKey(emp.id, prevOffDate)] = 'W';
    nextRoster[cellKey(emp.id, to)] = 'WO';
    changedDates.push(prevOffDate, to);
  }

  return changedDates.length > 0
    ? resolveCoverage({ ...state, roster: nextRoster }, changedDates, true, seed)
    : null;
}
