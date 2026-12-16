import { cellKey, dateRange } from '@/domain';
import type { AppState, Calendar, Employee, Leave, Process, Settings, Shift } from '@/domain';
import { nextEntityId } from './helpers';

export interface PodInput {
  name: string;
  leadId: string | null;
}

export interface BrandInput {
  name: string;
  podId: string;
}

export interface ProcessInput {
  brandId: string;
  name: string;
  calendar: Calendar;
  minStaff: number;
  dayMin: Record<number, number>;
  dateMin: Record<string, number>;
  shift: Shift;
  employeeIds: string[];
}

export interface EmployeeInput {
  name: string;
  podId: string;
  weeklyOffs: number;
  preferredOffDays: number[];
  allocations: string[];
}

export function upsertPod(
  app: AppState,
  id: string | null,
  input: PodInput,
): { next: AppState; id: string } {
  const podId = id ?? nextEntityId('POD', app.pods, 1);
  const pods = id
    ? app.pods.map((p) => (p.id === id ? { ...p, ...input } : p))
    : [...app.pods, { id: podId, name: input.name, leadId: input.leadId }];
  const employees = input.leadId
    ? app.employees.map((e) => (e.id === input.leadId ? { ...e, podId } : e))
    : app.employees;
  return {
    next: { ...app, pods, employees, status: 'Draft', publishOverrideConfirmed: false },
    id: podId,
  };
}

export function removePod(
  app: AppState,
  id: string,
): { ok: boolean; next: AppState; error?: string } {
  if (app.employees.some((e) => e.podId === id) || app.brands.some((b) => b.podId === id)) {
    return { ok: false, next: app, error: 'Move this pod’s employees and brands first' };
  }
  return {
    ok: true,
    next: {
      ...app,
      pods: app.pods.filter((p) => p.id !== id),
      status: 'Draft',
      publishOverrideConfirmed: false,
    },
  };
}

export function upsertBrand(
  app: AppState,
  id: string | null,
  input: BrandInput,
): { next: AppState; id: string } {
  const brandId = id ?? nextEntityId('B', app.brands);
  const brands = id
    ? app.brands.map((b) => (b.id === id ? { ...b, ...input } : b))
    : [...app.brands, { id: brandId, name: input.name, podId: input.podId }];
  return {
    next: { ...app, brands, status: 'Draft', publishOverrideConfirmed: false },
    id: brandId,
  };
}

export function removeBrand(app: AppState, id: string): AppState {
  const procIds = new Set(app.processes.filter((p) => p.brandId === id).map((p) => p.id));
  return {
    ...app,
    brands: app.brands.filter((b) => b.id !== id),
    processes: app.processes.filter((p) => p.brandId !== id),
    employees: app.employees.map((e) => ({
      ...e,
      allocations: e.allocations.filter((pid) => !procIds.has(pid)),
    })),
    covers: app.covers.filter((c) => !procIds.has(c.processId)),
    status: 'Draft',
    publishOverrideConfirmed: false,
  };
}

export function upsertProcess(
  app: AppState,
  id: string | null,
  input: ProcessInput,
): { next: AppState; id: string } {
  const procId = id ?? nextEntityId('P', app.processes);
  const record: Process = {
    id: procId,
    brandId: input.brandId,
    name: input.name,
    calendar: input.calendar,
    minStaff: input.minStaff,
    dayMin: input.dayMin,
    dateMin: input.dateMin,
    shift: input.shift,
  };
  const processes = id
    ? app.processes.map((p) => (p.id === id ? record : p))
    : [...app.processes, record];
  const chosen = new Set(input.employeeIds);
  const employees = app.employees.map((e) => {
    const without = e.allocations.filter((pid) => pid !== procId);
    return chosen.has(e.id)
      ? { ...e, allocations: [...without, procId] }
      : { ...e, allocations: without };
  });
  return {
    next: { ...app, processes, employees, status: 'Draft', publishOverrideConfirmed: false },
    id: procId,
  };
}

export function removeProcess(app: AppState, id: string): AppState {
  return {
    ...app,
    processes: app.processes.filter((p) => p.id !== id),
    employees: app.employees.map((e) => ({
      ...e,
      allocations: e.allocations.filter((pid) => pid !== id),
    })),
    covers: app.covers.filter((c) => c.processId !== id),
    status: 'Draft',
    publishOverrideConfirmed: false,
  };
}

export function upsertEmployee(
  app: AppState,
  id: string | null,
  input: EmployeeInput,
): { next: AppState; id: string } {
  const empId = id ?? nextEntityId('E', app.employees);
  const record: Employee = {
    id: empId,
    name: input.name,
    podId: input.podId,
    weeklyOffs: input.weeklyOffs,
    preferredOffDays: input.preferredOffDays,
    allocations: input.allocations,
  };
  const employees = id
    ? app.employees.map((e) => (e.id === id ? record : e))
    : [...app.employees, record];
  return {
    next: { ...app, employees, status: 'Draft', publishOverrideConfirmed: false },
    id: empId,
  };
}

export function removeEmployee(app: AppState, id: string): AppState {
  return {
    ...app,
    employees: app.employees.filter((e) => e.id !== id),
    covers: app.covers.filter((c) => c.employeeId !== id),
    leaves: app.leaves.filter((l) => l.employeeId !== id),
    pods: app.pods.map((p) => (p.leadId === id ? { ...p, leadId: null } : p)),
    status: 'Draft',
    publishOverrideConfirmed: false,
  };
}

export function upsertHoliday(app: AppState, date: string, name: string): AppState {
  const holidays = [...app.holidays.filter((h) => h.date !== date), { date, name }];
  return { ...app, holidays, status: 'Draft', publishOverrideConfirmed: false };
}

export function removeHoliday(app: AppState, date: string): AppState {
  return {
    ...app,
    holidays: app.holidays.filter((h) => h.date !== date),
    status: 'Draft',
    publishOverrideConfirmed: false,
  };
}

export function addLeaveRange(
  app: AppState,
  employeeId: string,
  from: string,
  to: string,
  type: 'L' | 'CO',
): AppState {
  const dates = dateRange(from, to < from ? from : to);
  const dateSet = new Set(dates);
  const leaves: Leave[] = [
    ...app.leaves.filter((l) => !(l.employeeId === employeeId && dateSet.has(l.date))),
    ...dates.map((date) => ({ employeeId, date, type })),
  ];
  const roster = { ...app.roster };
  for (const d of dates) {
    roster[cellKey(employeeId, d)] = type;
  }
  return {
    ...app,
    leaves,
    roster,
    covers: app.covers.filter(
      (c) => !(c.employeeId === employeeId && dateSet.has(c.date) && c.origin === 'auto'),
    ),
    status: 'Draft',
    publishOverrideConfirmed: false,
  };
}

export function updateSettingsState(app: AppState, patch: Partial<Settings>): AppState {
  return {
    ...app,
    settings: { ...app.settings, ...patch },
    status: 'Draft',
    publishOverrideConfirmed: false,
  };
}
