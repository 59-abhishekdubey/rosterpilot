import { cellKey, daysOf } from '@/domain';
import type { AppState, CoverAssignment, Issue, Operation } from '@/domain';
import { deriveBaseSchedule } from './base';
import { finalizeChange } from './changeDiff';
import { validate } from './validate';

export { applyHolidayChange } from './holidayChange';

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

/**
 * Apply an atomic roster/staffing Operation without rebuilding the whole month,
 * optionally auto-resolving affected dates, and compute new vs resolved issues.
 */
export function applyChange(
  state: AppState,
  op: Operation,
  options: ChangeOptions = {},
): ChangeResult {
  const beforeIssues = validate(state);
  const { next: updated, affectedDates } = applyOperation(state, op);
  return finalizeChange(beforeIssues, updated, affectedDates, options);
}

/**
 * Apply a batch of atomic Operations sequentially and compute issue diffs once
 * against the initial state so intermediate transitions do not emit transient issues.
 */
export function applyBatchChanges(
  state: AppState,
  ops: readonly Operation[],
  options: ChangeOptions = {},
): ChangeResult {
  const beforeIssues = validate(state);
  let current = state;
  const affected = new Set<string>();
  for (const op of ops) {
    const step = applyOperation(current, op);
    current = step.next;
    step.affectedDates.forEach((d) => affected.add(d));
  }
  return finalizeChange(beforeIssues, current, Array.from(affected), options);
}
