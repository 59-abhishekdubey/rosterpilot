import { cellKey, daysOf } from '@/domain';
import type { AppState, CoverAssignment, Fix, Issue, Operation } from '@/domain';
import { deriveBaseSchedule } from './base';
import { resolveCoverage } from './coverage';
import { suggestFixes } from './suggest';
import { validate } from './validate';

/** Options controlling how applyChange evaluates and repairs affected dates. */
export interface ChangeOptions {
  autoResolve?: boolean;
  seed?: number;
}

/** Result returned by applyChange containing the next state and issue diff. */
export interface ChangeResult {
  next: AppState;
  newIssues: Issue[];
  resolved: Issue[];
  affectedDates: string[];
}

/** Pure immutable undo/redo history stack for AppState snapshots. */
export interface HistoryStack {
  past: AppState[];
  present: AppState;
  future: AppState[];
}

export function createHistory(initial: AppState): HistoryStack {
  return { past: [], present: initial, future: [] };
}

export function pushHistory(history: HistoryStack, next: AppState): HistoryStack {
  return {
    past: [...history.past, history.present],
    present: next,
    future: [],
  };
}

export function undoHistory(history: HistoryStack): HistoryStack {
  if (history.past.length === 0) {
    return history;
  }
  const prev = history.past[history.past.length - 1]!;
  return {
    past: history.past.slice(0, -1),
    present: prev,
    future: [history.present, ...history.future],
  };
}

export function redoHistory(history: HistoryStack): HistoryStack {
  if (history.future.length === 0) {
    return history;
  }
  const next = history.future[0]!;
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  };
}

function issueSignature(issue: Issue): string {
  return `${issue.id}|${JSON.stringify(issue.dates ?? [])}`;
}

function hasLeaveOn(state: AppState, employeeId: string, date: string): boolean {
  return state.leaves.some((l) => l.employeeId === employeeId && l.date === date);
}

function applyOperation(
  state: AppState,
  op: Operation,
): { next: AppState; affectedDates: string[] } {
  switch (op.kind) {
    case 'SetStatus': {
      if (hasLeaveOn(state, op.employeeId, op.date)) {
        return { next: { ...state }, affectedDates: [op.date] };
      }
      const key = cellKey(op.employeeId, op.date);
      const locked = { ...state.locked };
      if (op.lock === false) {
        delete locked[key];
      } else {
        locked[key] = true;
      }
      const covers =
        op.status === 'W'
          ? state.covers
          : state.covers.filter(
              (c) => !(c.origin === 'auto' && c.employeeId === op.employeeId && c.date === op.date),
            );
      return {
        next: {
          ...state,
          roster: { ...state.roster, [key]: op.status },
          locked,
          covers,
          status: 'Draft',
          publishOverrideConfirmed: false,
        },
        affectedDates: [op.date],
      };
    }

    case 'AddLeave': {
      const key = cellKey(op.employeeId, op.date);
      const leaves = state.leaves.filter(
        (l) => !(l.employeeId === op.employeeId && l.date === op.date),
      );
      leaves.push({ employeeId: op.employeeId, date: op.date, type: op.type });
      const covers = state.covers.filter(
        (c) => !(c.origin === 'auto' && c.employeeId === op.employeeId && c.date === op.date),
      );
      return {
        next: {
          ...state,
          leaves,
          roster: { ...state.roster, [key]: op.type },
          covers,
          status: 'Draft',
          publishOverrideConfirmed: false,
        },
        affectedDates: [op.date],
      };
    }

    case 'RemoveLeave': {
      const key = cellKey(op.employeeId, op.date);
      const leaves = state.leaves.filter(
        (l) => !(l.employeeId === op.employeeId && l.date === op.date),
      );
      const locked = { ...state.locked };
      delete locked[key];
      const emp = state.employees.find((e) => e.id === op.employeeId);
      const nextState: AppState = {
        ...state,
        leaves,
        locked,
        status: 'Draft',
        publishOverrideConfirmed: false,
      };
      // Re-derive only the affected employee's cell on op.date so other employees' offs stay intact.
      const rederived = emp
        ? deriveBaseSchedule({ ...nextState, employees: [emp] }, [op.date])
        : nextState.roster;
      return {
        next: { ...nextState, roster: rederived },
        affectedDates: [op.date],
      };
    }

    case 'SetMinStaff': {
      const processes = state.processes.map((p) => {
        if (p.id !== op.processId) {
          return p;
        }
        if (op.date !== undefined) {
          return { ...p, dateMin: { ...p.dateMin, [op.date]: op.minStaff } };
        }
        if (op.weekday !== undefined) {
          return { ...p, dayMin: { ...p.dayMin, [op.weekday]: op.minStaff } };
        }
        return { ...p, minStaff: op.minStaff };
      });
      const affectedDates = op.date !== undefined ? [op.date] : daysOf(state.month);
      return {
        next: {
          ...state,
          processes,
          status: 'Draft',
          publishOverrideConfirmed: false,
        },
        affectedDates,
      };
    }

    case 'AssignCover': {
      const idx = state.covers.findIndex(
        (c) => c.employeeId === op.employeeId && c.processId === op.processId && c.date === op.date,
      );
      const entry: CoverAssignment = {
        employeeId: op.employeeId,
        processId: op.processId,
        date: op.date,
        origin: 'manual',
      };
      const covers = [...state.covers];
      if (idx >= 0) {
        covers[idx] = entry;
      } else {
        covers.push(entry);
      }
      return {
        next: {
          ...state,
          covers,
          status: 'Draft',
          publishOverrideConfirmed: false,
        },
        affectedDates: [op.date],
      };
    }

    case 'SwapOff': {
      if (
        op.from === op.to ||
        hasLeaveOn(state, op.employeeId, op.from) ||
        hasLeaveOn(state, op.employeeId, op.to)
      ) {
        return { next: { ...state }, affectedDates: [op.from, op.to] };
      }
      const fromKey = cellKey(op.employeeId, op.from);
      const toKey = cellKey(op.employeeId, op.to);
      const covers = state.covers.filter(
        (c) => !(c.origin === 'auto' && c.employeeId === op.employeeId && c.date === op.to),
      );
      return {
        next: {
          ...state,
          roster: { ...state.roster, [fromKey]: 'W', [toKey]: 'WO' },
          locked: { ...state.locked, [fromKey]: true, [toKey]: true },
          covers,
          status: 'Draft',
          publishOverrideConfirmed: false,
        },
        affectedDates: [op.from, op.to],
      };
    }
  }
}

function attachCoverageSuggestions(
  state: AppState,
  issues: readonly Issue[],
  affectedDates: readonly string[],
  seed: number,
): Issue[] {
  const affectedSet = new Set(affectedDates);
  return issues.map((issue) => {
    if (issue.category !== 'Coverage' || !issue.processId || !issue.dates?.length) {
      return issue;
    }
    const targetGap = issue.dates.find((g) => affectedSet.has(g.date)) ?? issue.dates[0];
    if (!targetGap) {
      return issue;
    }
    const suggestions: Fix[] = suggestFixes(state, issue.processId, targetGap.date, seed);
    return { ...issue, suggestions };
  });
}

function diffIssues(
  beforeIssues: readonly Issue[],
  afterIssues: readonly Issue[],
  nextState: AppState,
  affectedDates: readonly string[],
  seed: number,
): { newIssues: Issue[]; resolved: Issue[] } {
  const beforeNonCov = beforeIssues.filter((i) => i.category !== 'Coverage');
  const afterNonCov = afterIssues.filter((i) => i.category !== 'Coverage');
  const beforeSigs = new Set(beforeNonCov.map(issueSignature));
  const afterSigs = new Set(afterNonCov.map(issueSignature));

  const newIssues: Issue[] = afterNonCov.filter((i) => !beforeSigs.has(issueSignature(i)));
  const resolved: Issue[] = beforeNonCov.filter((i) => !afterSigs.has(issueSignature(i)));

  // Diff Coverage issues at (processId, date) granularity so partial fixes report exact resolved/new dates.
  type GapMap = Map<
    string,
    { issue: Issue; dates: Map<string, { date: string; have: number; need: number }> }
  >;
  const toGapMap = (list: readonly Issue[]): GapMap => {
    const map: GapMap = new Map();
    for (const iss of list) {
      if (iss.category !== 'Coverage' || !iss.processId) continue;
      const dMap = new Map<string, { date: string; have: number; need: number }>();
      for (const g of iss.dates ?? []) {
        dMap.set(g.date, g);
      }
      map.set(iss.processId, { issue: iss, dates: dMap });
    }
    return map;
  };

  const beforeCov = toGapMap(beforeIssues);
  const afterCov = toGapMap(afterIssues);

  for (const [procId, afterEntry] of afterCov) {
    const prevDates = beforeCov.get(procId)?.dates;
    const added = Array.from(afterEntry.dates.values()).filter((g) => !prevDates?.has(g.date));
    if (added.length > 0) {
      newIssues.push({ ...afterEntry.issue, dates: added });
    }
  }
  for (const [procId, beforeEntry] of beforeCov) {
    const nextDates = afterCov.get(procId)?.dates;
    const fixed = Array.from(beforeEntry.dates.values()).filter((g) => !nextDates?.has(g.date));
    if (fixed.length > 0) {
      resolved.push({ ...beforeEntry.issue, dates: fixed });
    }
  }

  return {
    newIssues: attachCoverageSuggestions(nextState, newIssues, affectedDates, seed),
    resolved,
  };
}

/**
 * Apply an atomic roster/staffing Operation without rebuilding the whole month,
 * optionally auto-resolving affected dates, and compute new vs resolved issues.
 */
export function applyChange(
  state: AppState,
  op: Operation,
  options: ChangeOptions = {},
): ChangeResult {
  const seed = options.seed ?? 11;
  const beforeIssues = validate(state);
  const { next: updated, affectedDates } = applyOperation(state, op);
  const next = options.autoResolve ? resolveCoverage(updated, affectedDates, true, seed) : updated;
  const afterIssues = validate(next);

  const { newIssues, resolved } = diffIssues(beforeIssues, afterIssues, next, affectedDates, seed);
  return { next, newIssues, resolved, affectedDates };
}
