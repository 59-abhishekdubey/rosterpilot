/** Roster cell status for one employee on one date. */
export type Status = 'W' | 'WO' | 'PH' | 'L' | 'CO';

/** Process shift classification. */
export type Shift = 'Day' | 'Evening' | 'Night';

/** Issue severity tier: mandatory > rule > preference > info. */
export type Severity = 'mandatory' | 'rule' | 'preference' | 'info';

/** Pod grouping employees and brands under a lead. */
export interface Pod {
  id: string;
  name: string;
  leadId: string | null;
}

/** Client brand belonging to a pod. */
export interface Brand {
  id: string;
  name: string;
  podId: string;
}

/** Operating calendar for a process (days 0=Sun..6=Sat, plus public holiday closure flag). */
export interface Calendar {
  days: number[];
  phOff: boolean;
}

/** Operational process under a brand with staffing requirements and shift. */
export interface Process {
  id: string;
  brandId: string;
  name: string;
  calendar: Calendar;
  minStaff: number;
  dayMin: Record<number, number>;
  dateMin: Record<string, number>;
  shift: Shift;
}

/** Team member allocated to one or more processes. */
export interface Employee {
  id: string;
  name: string;
  podId: string;
  weeklyOffs: number;
  preferredOffDays: number[];
  allocations: string[];
}

/** Public holiday entry. */
export interface Holiday {
  date: string;
  name: string;
}

/** Approved leave or comp-off entry (always wins over derived schedule and locked cells). */
export interface Leave {
  employeeId: string;
  date: string;
  type: 'L' | 'CO';
}

/** Temporary backup cover duty assigned to an employee for a process on a date. */
export interface CoverAssignment {
  employeeId: string;
  date: string;
  processId: string;
  origin: 'auto' | 'manual';
}

/** Global scheduling rule settings. */
export interface Settings {
  maxLoad: number;
  maxConsecutive: number;
  allowCrossPod: boolean;
}

/** Serialisable application state for a single roster month. */
export interface AppState {
  schemaVersion: 1;
  month: string;
  pods: Pod[];
  brands: Brand[];
  processes: Process[];
  employees: Employee[];
  holidays: Holiday[];
  leaves: Leave[];
  roster: Record<string, Status>;
  locked: Record<string, true>;
  covers: CoverAssignment[];
  /** Optional trailing working-day streak from previous month per employeeId. */
  carryOverStreaks?: Record<string, number>;
  settings: Settings;
  status: 'Draft' | 'Published';
  publishOverrideConfirmed?: boolean;
}

/** Actionable repair option attached to a validation issue. */
export type Fix =
  | { kind: 'cover'; employeeId: string; processId: string; date: string }
  | { kind: 'swapOff'; employeeId: string; from: string; to: string }
  | { kind: 'manual'; hint: string };

/** Validation finding emitted by the engine. */
export interface Issue {
  id: string;
  severity: Severity;
  category: string;
  title: string;
  detail: string;
  processId?: string;
  employeeId?: string;
  dates?: { date: string; have: number; need: number }[];
  suggestions?: Fix[];
}

/** Atomic state mutation handled by engine/applyChange. */
export type Operation =
  | { kind: 'SetStatus'; employeeId: string; date: string; status: Status; lock?: boolean }
  | { kind: 'AddLeave'; employeeId: string; date: string; type: 'L' | 'CO' }
  | { kind: 'RemoveLeave'; employeeId: string; date: string }
  | { kind: 'SetMinStaff'; processId: string; minStaff: number; date?: string; weekday?: number }
  | { kind: 'AssignCover'; employeeId: string; processId: string; date: string }
  | { kind: 'SwapOff'; employeeId: string; from: string; to: string };
