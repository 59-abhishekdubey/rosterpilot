import type { AppState, Brand, Employee, Process } from '@/domain';
import type { RosterScope } from '../store';

export interface ResolvedScope {
  scopeOptions: [string, string][];
  activeSid: string | null;
  procs: Process[];
  emps: Employee[];
}

/** Resolve scope selector options, active ID, visible processes, and visible employees for RosterView. */
export function resolveRosterScope(
  app: AppState,
  scope: RosterScope,
  scopeId: string | null,
  brandById: ReadonlyMap<string, Brand>,
  procById: ReadonlyMap<string, Process>,
  empById: ReadonlyMap<string, Employee>,
): ResolvedScope {
  const scopeOptions: [string, string][] =
    scope === 'pod'
      ? app.pods.map((p) => [p.id, p.name])
      : scope === 'brand'
        ? app.brands.map((b) => [b.id, b.name])
        : scope === 'process'
          ? app.processes.map((p) => [p.id, `${brandById.get(p.brandId)?.name ?? ''} · ${p.name}`])
          : scope === 'employee'
            ? app.employees.map((e) => [e.id, e.name])
            : [];

  const activeSid =
    scope !== 'company'
      ? (scopeOptions.find((o) => o[0] === scopeId)?.[0] ?? scopeOptions[0]?.[0] ?? null)
      : null;

  const involved = (list: readonly Process[]) => {
    const pidSet = new Set(list.map((p) => p.id));
    const ids = new Set<string>();
    for (const e of app.employees) {
      if (e.allocations.some((pid) => pidSet.has(pid))) ids.add(e.id);
    }
    for (const c of app.covers) {
      if (pidSet.has(c.processId) && c.date.startsWith(app.month)) ids.add(c.employeeId);
    }
    return app.employees.filter((e) => ids.has(e.id));
  };

  let procs: Process[] = [];
  let emps: Employee[] = [];
  if (scope === 'company') {
    emps = app.employees;
  } else if (scope === 'pod') {
    procs = app.processes.filter((p) => brandById.get(p.brandId)?.podId === activeSid);
    emps = app.employees.filter((e) => e.podId === activeSid);
  } else if (scope === 'brand') {
    procs = app.processes.filter((p) => p.brandId === activeSid);
    emps = involved(procs);
  } else if (scope === 'process') {
    const p = activeSid ? procById.get(activeSid) : undefined;
    procs = p ? [p] : [];
    emps = involved(procs);
  } else if (scope === 'employee') {
    const e = activeSid ? empById.get(activeSid) : undefined;
    emps = e ? [e] : [];
  }

  return { scopeOptions, activeSid, procs, emps };
}
