import { daysOf } from '@/domain';
import type { AppState } from '@/domain';
import { deriveBaseSchedule } from './base';
import { resolveCoverage } from './coverage';
import { placeWeeklyOffs } from './weeklyOff';

/**
 * Generate a complete monthly roster purely and deterministically:
 * deriveBaseSchedule -> placeWeeklyOffs -> resolveCoverage.
 * Preserves locked cells, approved leaves/comp-offs, and manual covers.
 */
export function generate(state: AppState, seed = 11): AppState {
  const days = daysOf(state.month);
  const daySet = new Set(days);
  const manualCovers = state.covers.filter((c) => c.origin === 'manual' || !daySet.has(c.date));
  const cleanState: AppState = { ...state, covers: manualCovers };

  const baseRoster = deriveBaseSchedule(cleanState, days);
  const withWeeklyOffs = placeWeeklyOffs(cleanState, baseRoster, seed);

  const intermediate: AppState = {
    ...cleanState,
    roster: withWeeklyOffs,
    status: 'Draft',
    publishOverrideConfirmed: false,
  };

  return resolveCoverage(intermediate, days, true, seed);
}

/**
 * Count each employee's trailing consecutive working ('W') days at the end of `prevState.month`
 * so the next month's validator and optimiser enforce cross-month consecutive-day limits.
 */
export function computeCarryOverStreaks(prevState: AppState): Record<string, number> {
  const days = daysOf(prevState.month);
  const streaks: Record<string, number> = {};
  for (const emp of prevState.employees) {
    let trailing = 0;
    for (let i = days.length - 1; i >= 0; i--) {
      if (prevState.roster[`${emp.id}|${days[i]!}`] === 'W') {
        trailing++;
      } else {
        break;
      }
    }
    if (trailing > 0) {
      streaks[emp.id] = trailing;
    }
  }
  return streaks;
}

function isConsecutiveMonth(prevMonth: string, nextMonth: string): boolean {
  const [py, pm] = prevMonth.split('-').map(Number);
  const [ny, nm] = nextMonth.split('-').map(Number);
  if (!py || !pm || !ny || !nm) return false;
  return py * 12 + (pm - 1) + 1 === ny * 12 + (nm - 1);
}

/**
 * Prepare a clean state for `nextMonth`, carrying forward trailing working streaks when
 * advancing sequentially to the immediate next calendar month.
 */
export function prepareNextMonth(prevState: AppState, nextMonth: string): AppState {
  if (nextMonth === prevState.month) {
    return prevState;
  }
  const carryOverStreaks = isConsecutiveMonth(prevState.month, nextMonth)
    ? computeCarryOverStreaks(prevState)
    : {};
  return {
    ...prevState,
    month: nextMonth,
    roster: {},
    locked: {},
    covers: [],
    carryOverStreaks,
    status: 'Draft',
    publishOverrideConfirmed: false,
  };
}
