import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import { dateRange, type AppState } from '@/domain';
import { buildLeaveEditOps, runHolidayUpdate, runOperationsBatch } from './storeHelpers';
import {
  applyChange,
  createHistory,
  generate,
  optimise,
  prepareNextMonth,
  pushHistory,
  resolveCoverage,
  undoHistory,
  validate,
} from '@/engine';
import {
  removeBrand,
  removeEmployee,
  removePod,
  removeProcess,
  updateSettingsState,
  upsertBrand,
  upsertEmployee,
  upsertPod,
  upsertProcess,
} from './crud';
import {
  DARK_MODE_KEY,
  loadDarkMode,
  loadInitialApp,
  loadSampleApp,
  parseAppImport,
  persistApp,
  persistDarkMode,
  STORAGE_KEY,
} from './storage';
import { loadAppFromIndexedDb } from './indexedDb';
import type { ImpactSummary, RosterScope, RosterStoreState, ViewId } from './storeTypes';

export { DARK_MODE_KEY, parseAppImport, STORAGE_KEY };
export type { ImpactSummary, RosterScope, RosterStoreState, ViewId };

export function createRosterStore(initialApp?: AppState) {
  const bootApp = initialApp ?? loadInitialApp();
  const bootIssues = validate(bootApp);

  return createStore<RosterStoreState>((set, get) => {
    let revision = 0;

    const commitApp = (
      nextApp: AppState,
      recordUndo: boolean,
      markDirty = false,
      persist = true,
    ) => {
      revision++;
      const nextHistory = recordUndo ? pushHistory(get().history, nextApp) : createHistory(nextApp);
      const issues = validate(nextApp);
      if (persist) {
        persistApp(nextApp);
      }
      set({
        app: nextApp,
        history: nextHistory,
        canUndo: nextHistory.past.length > 0,
        issues,
        dirty: markDirty ? true : get().dirty,
      });
    };

    return {
      app: bootApp,
      history: createHistory(bootApp),
      canUndo: false,
      issues: bootIssues,
      view: 'roster',
      scope: 'company',
      scopeId: null,
      issueFilter: 'all',
      searchQuery: '',
      coveragePodFilter: 'all',
      coverageGapsOnly: false,
      dirty: false,
      darkMode: loadDarkMode(),
      toastMessage: null,
      impact: null,

      setView: (view) => set({ view }),
      setScope: (scope, scopeId = null) => set({ scope, scopeId }),
      setIssueFilter: (issueFilter) => set({ issueFilter }),
      setSearchQuery: (searchQuery) => set({ searchQuery }),
      setCoveragePodFilter: (coveragePodFilter) => set({ coveragePodFilter }),
      setCoverageGapsOnly: (coverageGapsOnly) => set({ coverageGapsOnly }),
      setMonth: (month) => {
        const next = prepareNextMonth(get().app, month);
        commitApp(next, false, true);
        set({ impact: null });
      },
      toggleDarkMode: () => {
        const nextDark = !get().darkMode;
        persistDarkMode(nextDark);
        set({ darkMode: nextDark });
      },
      showToast: (toastMessage) => set({ toastMessage }),

      generateRoster: (withOptimise = true) => {
        const base = generate(get().app, 11);
        const final = withOptimise ? optimise(base, 11) : base;
        commitApp(final, true, false);
        set({ dirty: false, impact: null });
        const kept = Object.keys(final.locked).length;
        get().showToast(
          kept > 0 ? `Roster generated · kept ${kept} manual edits` : 'Roster generated',
        );
      },

      optimiseRoster: () => {
        const next = optimise(get().app, 11);
        commitApp(next, true, false);
        get().showToast('Schedule optimised');
      },

      autoFillGaps: (dates) => {
        const beforeGaps = get().issues.filter((i) => i.category === 'Coverage').length;
        const next = resolveCoverage(get().app, dates, false, 11);
        commitApp(next, true, false);
        const afterGaps = get().issues.filter((i) => i.category === 'Coverage').length;
        const resolved = Math.max(0, beforeGaps - afterGaps);
        get().showToast(
          resolved > 0
            ? `${resolved} coverage gap issue${resolved > 1 ? 's' : ''} resolved`
            : 'Backup cover applied where eligible',
        );
      },

      applyOp: (op, title) => {
        const res = applyChange(get().app, op);
        commitApp(res.next, true, false);
        if (title) {
          set({
            impact: {
              title,
              newIssues: res.newIssues,
              resolved: res.resolved,
              affectedDates: res.affectedDates,
            },
          });
        }
        return { newIssues: res.newIssues, resolved: res.resolved };
      },

      applyOps: (ops, title) => {
        const { next, impact } = runOperationsBatch(get().app, ops, title);
        commitApp(next, true, false);
        set({ impact });
        return { newIssues: impact.newIssues, resolved: impact.resolved };
      },

      undo: () => {
        const undone = undoHistory(get().history);
        const issues = validate(undone.present);
        persistApp(undone.present);
        set({
          app: undone.present,
          history: undone,
          canUndo: undone.past.length > 0,
          issues,
          impact: null,
          toastMessage: 'Change undone',
        });
      },

      publish: (confirmOverride = false) => {
        const mandatoryCount = get().issues.filter((i) => i.severity === 'mandatory').length;
        if (mandatoryCount > 0 && !confirmOverride) {
          return { ok: false, mandatoryCount };
        }
        const next: AppState = {
          ...get().app,
          status: 'Published',
          publishOverrideConfirmed: mandatoryCount > 0,
        };
        commitApp(next, true, false);
        get().showToast(
          mandatoryCount > 0 ? 'Roster published with manager override' : 'Roster published',
        );
        return { ok: true, mandatoryCount };
      },

      savePod: (id, input) => {
        const { next, id: podId } = upsertPod(get().app, id, input);
        commitApp(next, true, true);
        get().showToast(id ? 'Pod updated' : 'Pod added');
        return podId;
      },
      deletePod: (id) => {
        const res = removePod(get().app, id);
        if (!res.ok) {
          get().showToast(res.error ?? 'Cannot delete pod');
          return { ok: false, error: res.error };
        }
        commitApp(res.next, true, true);
        get().showToast('Pod deleted');
        return { ok: true };
      },
      saveBrand: (id, input) => {
        const { next, id: brandId } = upsertBrand(get().app, id, input);
        commitApp(next, true, true);
        get().showToast(id ? 'Brand updated' : 'Brand added');
        return brandId;
      },
      deleteBrand: (id) => {
        commitApp(removeBrand(get().app, id), true, true);
        get().showToast('Brand deleted');
      },
      saveProcess: (id, input) => {
        const { next, id: procId } = upsertProcess(get().app, id, input);
        commitApp(next, true, true);
        get().showToast(id ? 'Process updated' : 'Process added');
        return procId;
      },
      deleteProcess: (id) => {
        commitApp(removeProcess(get().app, id), true, true);
        get().showToast('Process deleted');
      },
      saveEmployee: (id, input) => {
        const { next, id: empId } = upsertEmployee(get().app, id, input);
        commitApp(next, true, true);
        get().showToast(id ? 'Employee updated' : 'Employee added');
        return empId;
      },
      deleteEmployee: (id) => {
        commitApp(removeEmployee(get().app, id), true, true);
        get().showToast('Employee removed');
      },
      saveHoliday: (date, name) => get().editHoliday(null, date, name),
      editHoliday: (oldDate, date, name) => {
        const { next, impact, toast } = runHolidayUpdate(get().app, oldDate, { date, name });
        commitApp(next, true, false);
        set({ impact });
        get().showToast(toast);
      },
      deleteHoliday: (date) => {
        const { next, impact, toast } = runHolidayUpdate(get().app, date, null);
        commitApp(next, true, false);
        set({ impact });
        get().showToast(toast);
      },
      addLeave: (employeeId, from, to, type) => {
        const dates = dateRange(from, to < from ? from : to);
        const empName = get().app.employees.find((e) => e.id === employeeId)?.name ?? employeeId;
        get().applyOps(
          dates.map((date) => ({ kind: 'AddLeave', employeeId, date, type })),
          `${empName} · ${type === 'CO' ? 'Comp-off' : 'Leave'} ${from}`,
        );
        get().showToast('Leave added');
      },
      editLeave: (oldEmployeeId, oldDate, employeeId, date, type) => {
        const empName = get().app.employees.find((e) => e.id === employeeId)?.name ?? employeeId;
        const ops = buildLeaveEditOps(oldEmployeeId, oldDate, employeeId, date, type);
        get().applyOps(ops, `${empName} · ${type === 'CO' ? 'Comp-off' : 'Leave'} ${date}`);
        get().showToast('Leave updated');
      },
      deleteLeave: (employeeId, date) => {
        const empName = get().app.employees.find((e) => e.id === employeeId)?.name ?? employeeId;
        get().applyOp(
          { kind: 'RemoveLeave', employeeId, date },
          `Leave removed · ${empName} ${date}`,
        );
        get().showToast('Leave removed');
      },
      updateSettings: (patch) => {
        commitApp(updateSettingsState(get().app, patch), true, true);
        get().showToast('Setting saved — regenerate to apply');
      },

      importAppState: (rawJson) => {
        const next = parseAppImport(rawJson);
        commitApp(next, false, false);
        set({ dirty: false, impact: null, toastMessage: 'Data imported' });
      },
      resetSample: () => {
        const fresh = loadSampleApp();
        commitApp(fresh, false, false);
        set({ dirty: false, impact: null, toastMessage: 'Sample data restored' });
      },
      hydrateIndexedDb: async () => {
        const startRevision = revision;
        const saved = await loadAppFromIndexedDb();
        if (!saved || revision !== startRevision) return;
        commitApp(saved, false, false, false);
      },
    };
  });
}

export const rosterStore = createRosterStore();

export function useRosterStore<T>(selector: (state: RosterStoreState) => T): T {
  return useStore(rosterStore, selector);
}
