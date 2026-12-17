import type { AppState, Issue, Operation, Settings, Severity } from '@/domain';
import type { HistoryStack } from '@/engine';
import type { BrandInput, EmployeeInput, PodInput, ProcessInput } from './crud';

export type ViewId =
  | 'roster'
  | 'coverage'
  | 'issues'
  | 'changes'
  | 'employees'
  | 'brands'
  | 'pods'
  | 'calendar'
  | 'settings';

export type RosterScope = 'company' | 'pod' | 'brand' | 'process' | 'employee';

export interface ImpactSummary {
  title: string;
  newIssues: Issue[];
  resolved: Issue[];
  affectedDates: string[];
}

export interface RosterStoreState {
  app: AppState;
  history: HistoryStack;
  canUndo: boolean;
  issues: Issue[];
  view: ViewId;
  scope: RosterScope;
  scopeId: string | null;
  issueFilter: 'all' | Severity;
  searchQuery: string;
  coveragePodFilter: string;
  coverageGapsOnly: boolean;
  dirty: boolean;
  darkMode: boolean;
  toastMessage: string | null;
  impact: ImpactSummary | null;

  setView: (view: ViewId) => void;
  setScope: (scope: RosterScope, scopeId?: string | null) => void;
  setIssueFilter: (sev: 'all' | Severity) => void;
  setSearchQuery: (q: string) => void;
  setCoveragePodFilter: (podId: string) => void;
  setCoverageGapsOnly: (gapsOnly: boolean) => void;
  setMonth: (month: string) => void;
  toggleDarkMode: () => void;
  showToast: (msg: string | null) => void;

  generateRoster: (withOptimise?: boolean) => void;
  optimiseRoster: () => void;
  autoFillGaps: (dates?: string[]) => void;
  applyOp: (op: Operation, title?: string) => { newIssues: Issue[]; resolved: Issue[] };
  applyOps: (ops: readonly Operation[], title: string) => { newIssues: Issue[]; resolved: Issue[] };
  undo: () => void;
  publish: (confirmOverride?: boolean) => { ok: boolean; mandatoryCount: number };

  savePod: (id: string | null, input: PodInput) => string;
  deletePod: (id: string) => { ok: boolean; error?: string };
  saveBrand: (id: string | null, input: BrandInput) => string;
  deleteBrand: (id: string) => void;
  saveProcess: (id: string | null, input: ProcessInput) => string;
  deleteProcess: (id: string) => void;
  saveEmployee: (id: string | null, input: EmployeeInput) => string;
  deleteEmployee: (id: string) => void;
  saveHoliday: (date: string, name: string) => void;
  editHoliday: (oldDate: string | null, date: string, name: string) => void;
  deleteHoliday: (date: string) => void;
  addLeave: (employeeId: string, from: string, to: string, type: 'L' | 'CO') => void;
  editLeave: (
    oldEmployeeId: string,
    oldDate: string,
    employeeId: string,
    date: string,
    type: 'L' | 'CO',
  ) => void;
  deleteLeave: (employeeId: string, date: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;

  importAppState: (rawJson: string) => void;
  resetSample: () => void;
  hydrateIndexedDb: () => Promise<void>;
}
