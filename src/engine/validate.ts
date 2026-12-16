import { cellKey, daysOf, dowOf, mondayIndex, weeksOf } from '@/domain';
import type {
  AppState,
  CoverAssignment,
  Employee,
  Issue,
  Process,
  Severity,
  Shift,
} from '@/domain';
import { allocatedProcesses, indexProcesses } from './base';
import { shiftIncompatible } from './requirement';

const DOW_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const STATUS_LABELS: Record<string, string> = {
  W: 'Working',
  WO: 'Weekly off',
  PH: 'Public holiday',
  L: 'Leave',
  CO: 'Comp-off',
};
const SEVERITY_RANK: Record<Severity, number> = {
  mandatory: 0,
  rule: 1,
  preference: 2,
  info: 3,
};

interface ValidateIndex {
  days: string[];
  daySet: Set<string>;
  dowByDate: Map<string, number>;
  holidaySet: Set<string>;
  procById: Map<string, Process>;
  empById: Map<string, Employee>;
  brandById: Map<string, AppState['brands'][number]>;
  empProcs: Map<string, Process[]>;
  procEmps: Map<string, Employee[]>;
  coversByProcDate: Map<string, CoverAssignment[]>;
  coversByEmpDate: Map<string, CoverAssignment[]>;
}

function buildValidateIndex(state: AppState): ValidateIndex {
  const days = daysOf(state.month);
  const daySet = new Set(days);
  const dowByDate = new Map<string, number>();
  for (const d of days) {
    dowByDate.set(d, dowOf(d));
  }
  const holidaySet = new Set(state.holidays.map((h) => h.date));
  const procById = indexProcesses(state.processes);
  const empById = new Map(state.employees.map((e) => [e.id, e]));
  const brandById = new Map(state.brands.map((b) => [b.id, b]));
  const empProcs = new Map<string, Process[]>();
  const procEmps = new Map<string, Employee[]>(state.processes.map((p) => [p.id, []]));

  for (const emp of state.employees) {
    const procs = allocatedProcesses(emp, procById);
    empProcs.set(emp.id, procs);
    for (const proc of procs) {
      procEmps.get(proc.id)?.push(emp);
    }
  }

  const coversByProcDate = new Map<string, CoverAssignment[]>();
  const coversByEmpDate = new Map<string, CoverAssignment[]>();
  for (const cov of state.covers) {
    if (!daySet.has(cov.date)) {
      continue;
    }
    const pk = `${cov.processId}|${cov.date}`;
    const pArr = coversByProcDate.get(pk);
    if (pArr) pArr.push(cov);
    else coversByProcDate.set(pk, [cov]);

    const ek = cellKey(cov.employeeId, cov.date);
    const eArr = coversByEmpDate.get(ek);
    if (eArr) eArr.push(cov);
    else coversByEmpDate.set(ek, [cov]);
  }

  return {
    days,
    daySet,
    dowByDate,
    holidaySet,
    procById,
    empById,
    brandById,
    empProcs,
    procEmps,
    coversByProcDate,
    coversByEmpDate,
  };
}

function fastOperatesOn(proc: Process, date: string, idx: ValidateIndex): boolean {
  const dow = idx.dowByDate.get(date) ?? dowOf(date);
  if (!proc.calendar.days.includes(dow)) {
    return false;
  }
  return !(proc.calendar.phOff && idx.holidaySet.has(date));
}

function fastRequirement(proc: Process, date: string, idx: ValidateIndex): number {
  if (!fastOperatesOn(proc, date, idx)) {
    return 0;
  }
  const dateOv = proc.dateMin[date];
  if (dateOv !== undefined) {
    return dateOv;
  }
  const dow = idx.dowByDate.get(date) ?? dowOf(date);
  const dayOv = proc.dayMin[dow];
  return dayOv !== undefined ? dayOv : proc.minStaff;
}

function activeShiftsForDay(
  state: AppState,
  emp: Employee,
  date: string,
  idx: ValidateIndex,
): Shift[] {
  if (state.roster[cellKey(emp.id, date)] !== 'W') {
    return [];
  }
  const shifts: Shift[] = [];
  for (const proc of idx.empProcs.get(emp.id) ?? []) {
    if (fastOperatesOn(proc, date, idx)) {
      shifts.push(proc.shift);
    }
  }
  for (const cov of idx.coversByEmpDate.get(cellKey(emp.id, date)) ?? []) {
    const proc = idx.procById.get(cov.processId);
    if (proc) {
      shifts.push(proc.shift);
    }
  }
  return shifts;
}

function validateProcesses(state: AppState, idx: ValidateIndex, out: Issue[]): void {
  for (const proc of state.processes) {
    const brandName = idx.brandById.get(proc.brandId)?.name ?? proc.brandId;
    const assigned = idx.procEmps.get(proc.id) ?? [];
    let maxNeed = 0;
    for (const d of idx.days) {
      const r = fastRequirement(proc, d, idx);
      if (r > maxNeed) maxNeed = r;
    }

    if (assigned.length === 0 && maxNeed > 0) {
      out.push({
        id: `mandatory:Allocation:${proc.id}:no-staff`,
        severity: 'mandatory',
        category: 'Allocation',
        title: `${brandName} · ${proc.name} has no employee assigned`,
        detail: 'Nobody is allocated to this process, so every operating day is uncovered.',
        processId: proc.id,
      });
    } else if (assigned.length > 0 && assigned.length < maxNeed) {
      out.push({
        id: `mandatory:Allocation:${proc.id}:understaffed`,
        severity: 'mandatory',
        category: 'Allocation',
        title: `${brandName} · ${proc.name}: understaffed by design`,
        detail: `Needs up to ${maxNeed} people on a day but only ${assigned.length} assigned.`,
        processId: proc.id,
      });
    }

    const gapDates: { date: string; have: number; need: number }[] = [];
    const gapNotes: string[] = [];
    const coverDates: string[] = [];

    for (const date of idx.days) {
      const need = fastRequirement(proc, date, idx);
      if (need <= 0) {
        continue;
      }
      const ownWorking: Employee[] = [];
      const seen = new Set<string>();
      for (const emp of assigned) {
        if (!seen.has(emp.id) && state.roster[cellKey(emp.id, date)] === 'W') {
          seen.add(emp.id);
          ownWorking.push(emp);
        }
      }
      let activeCovers = 0;
      for (const cov of idx.coversByProcDate.get(`${proc.id}|${date}`) ?? []) {
        if (!seen.has(cov.employeeId) && state.roster[cellKey(cov.employeeId, date)] === 'W') {
          seen.add(cov.employeeId);
          activeCovers++;
        }
      }
      const total = ownWorking.length + activeCovers;
      if (total < need) {
        gapDates.push({ date, have: total, need });
        const unavail = assigned
          .filter((e) => state.roster[cellKey(e.id, date)] !== 'W')
          .map(
            (e) =>
              `${e.name} (${STATUS_LABELS[state.roster[cellKey(e.id, date)] ?? ''] ?? 'unplanned'})`,
          );
        if (unavail.length > 0) {
          gapNotes.push(`${date}: ${unavail.join(', ')}`);
        }
      } else if (activeCovers > 0) {
        coverDates.push(date);
      }
    }

    if (gapDates.length > 0) {
      const note = gapNotes.length > 0 ? ` Unavailable: ${gapNotes.slice(0, 3).join('; ')}.` : '';
      out.push({
        id: `mandatory:Coverage:${proc.id}`,
        severity: 'mandatory',
        category: 'Coverage',
        title: `${brandName} · ${proc.name}: coverage gap on ${gapDates.length} day${gapDates.length > 1 ? 's' : ''}`,
        detail: `Required staffing is not met; mandatory client coverage outranks weekly-off preferences.${note}`,
        processId: proc.id,
        dates: gapDates,
      });
    }

    if (coverDates.length > 0) {
      out.push({
        id: `info:Backup:${proc.id}`,
        severity: 'info',
        category: 'Backup',
        title: `${brandName} · ${proc.name}: backup cover used on ${coverDates.length} day${coverDates.length > 1 ? 's' : ''}`,
        detail: `Assigned staff are off on ${coverDates.slice(0, 4).join(', ')}; pod-mates or backups are covering.`,
        processId: proc.id,
      });
    }
  }
}

function validateEmployees(state: AppState, idx: ValidateIndex, out: Issue[]): void {
  const weeks = weeksOf(idx.days);
  const firstDay = idx.days[0];
  const partialFirst = firstDay !== undefined && mondayIndex(firstDay) !== 0;

  for (const emp of state.employees) {
    const ownProcs = idx.empProcs.get(emp.id) ?? [];
    const allocShifts = Array.from(new Set(ownProcs.map((p) => p.shift)));
    const hasAllocClash = allocShifts.some((a) => allocShifts.some((b) => shiftIncompatible(a, b)));

    let dayShiftClashDate: string | null = null;
    if (!hasAllocClash) {
      for (const date of idx.days) {
        const dayShifts = Array.from(new Set(activeShiftsForDay(state, emp, date, idx)));
        if (dayShifts.some((a) => dayShifts.some((b) => shiftIncompatible(a, b)))) {
          dayShiftClashDate = date;
          break;
        }
      }
    }

    if (hasAllocClash || dayShiftClashDate !== null) {
      out.push({
        id: `mandatory:Shift:${emp.id}`,
        severity: 'mandatory',
        category: 'Shift',
        title: `${emp.name}: incompatible shifts`,
        detail: hasAllocClash
          ? `Allocated processes span ${allocShifts.join(' + ')} shifts, which cannot be worked by one person.`
          : `Night shift clashes with another shift on ${dayShiftClashDate}.`,
        employeeId: emp.id,
      });
    }

    if (emp.allocations.length === 0) {
      out.push({
        id: `rule:Allocation:${emp.id}:unassigned`,
        severity: 'rule',
        category: 'Allocation',
        title: `${emp.name} has no allocation`,
        detail: 'Employee is not assigned to any brand or process for this month.',
        employeeId: emp.id,
      });
    }

    const carryOver = Math.max(0, state.carryOverStreaks?.[emp.id] ?? 0);
    let run = carryOver;
    let streakStart = carryOver > 0 ? (idx.days[0] ?? 'previous-month') : '';
    let isLeading = carryOver === 0;
    let streakReported = false;
    for (const date of idx.days) {
      if (state.roster[cellKey(emp.id, date)] === 'W') {
        if (run === 0) {
          streakStart = date;
        }
        run++;
        if (
          !streakReported &&
          run > state.settings.maxConsecutive &&
          !(isLeading && partialFirst && streakStart === firstDay)
        ) {
          streakReported = true;
          const carryNote =
            carryOver > 0 && streakStart === idx.days[0]
              ? ` (including ${carryOver} carried over from the previous month)`
              : '';
          out.push({
            id: `rule:Rule:${emp.id}:streak:${streakStart}`,
            severity: 'rule',
            category: 'Rule',
            title: `${emp.name}: more than ${state.settings.maxConsecutive} consecutive working days`,
            detail: `Working streak starting ${streakStart}${carryNote} exceeds the ${state.settings.maxConsecutive}-day limit.`,
            employeeId: emp.id,
          });
        }
      } else {
        run = 0;
        isLeading = false;
        streakReported = false;
      }
    }

    for (let i = 0; i < idx.days.length - 1; i++) {
      const d1 = idx.days[i]!;
      const d2 = idx.days[i + 1]!;
      const s1 = activeShiftsForDay(state, emp, d1, idx);
      const s2 = activeShiftsForDay(state, emp, d2, idx);
      if (s1.includes('Night') && s2.includes('Day')) {
        out.push({
          id: `rule:Rule:${emp.id}:night-rest:${d1}`,
          severity: 'rule',
          category: 'Rule',
          title: `${emp.name}: Night shift followed by next-day Day shift`,
          detail: `Worked Night shift on ${d1} and scheduled for Day shift on ${d2} without rest gap.`,
          employeeId: emp.id,
        });
      }
    }

    const nonPrefDays: string[] = [];
    for (const wk of weeks) {
      const quota = Math.round((wk.length * emp.weeklyOffs) / 7);
      const woCount = wk.filter((d) => state.roster[cellKey(emp.id, d)] === 'WO').length;
      const lCount = wk.filter((d) => state.roster[cellKey(emp.id, d)] === 'L').length;
      if (woCount < quota && lCount === 0) {
        out.push({
          id: `rule:Rule:${emp.id}:wo:${wk[0]}`,
          severity: 'rule',
          category: 'Rule',
          title: `${emp.name}: weekly off missing`,
          detail: `Week of ${wk[0]} has ${woCount} of ${quota} required weekly off(s) (CO does not satisfy WO quota).`,
          employeeId: emp.id,
        });
      }
      if (emp.preferredOffDays.length > 0) {
        for (const d of wk) {
          if (
            state.roster[cellKey(emp.id, d)] === 'WO' &&
            ownProcs.some((p) => fastOperatesOn(p, d, idx)) &&
            !emp.preferredOffDays.includes(idx.dowByDate.get(d) ?? dowOf(d))
          ) {
            nonPrefDays.push(d);
          }
        }
      }
    }

    if (nonPrefDays.length > 0) {
      const prefNames = emp.preferredOffDays.map((i) => DOW_NAMES[i] ?? String(i)).join(', ');
      out.push({
        id: `preference:Preference:${emp.id}:pref-off`,
        severity: 'preference',
        category: 'Preference',
        title: `${emp.name}: ${nonPrefDays.length} weekly off${nonPrefDays.length > 1 ? 's' : ''} not on preferred day`,
        detail: `Preferred: ${prefNames}. Placed on: ${nonPrefDays.join(', ')}.`,
        employeeId: emp.id,
      });
    }
  }
}

function validateCoversAndLeaves(state: AppState, idx: ValidateIndex, out: Issue[]): void {
  const seenCoverIssues = new Set<string>();

  for (const cov of state.covers) {
    if (!idx.daySet.has(cov.date)) {
      continue;
    }
    const emp = idx.empById.get(cov.employeeId);
    const proc = idx.procById.get(cov.processId);
    if (!emp || !proc) {
      const id = `mandatory:Cover:${cov.employeeId}:${cov.processId}:${cov.date}:orphan`;
      if (!seenCoverIssues.has(id)) {
        seenCoverIssues.add(id);
        out.push({
          id,
          severity: 'mandatory',
          category: 'Cover',
          title: `Broken cover: unknown employee or process on ${cov.date}`,
          detail: `Cover assignment (${cov.employeeId} -> ${cov.processId}) references a missing record.`,
          employeeId: cov.employeeId,
          processId: cov.processId,
        });
      }
      continue;
    }
    const brandName = idx.brandById.get(proc.brandId)?.name ?? proc.brandId;
    if (state.roster[cellKey(cov.employeeId, cov.date)] !== 'W') {
      const id = `mandatory:Cover:${cov.employeeId}:${cov.processId}:${cov.date}`;
      if (!seenCoverIssues.has(id)) {
        seenCoverIssues.add(id);
        out.push({
          id,
          severity: 'mandatory',
          category: 'Cover',
          title: `Broken cover: ${emp.name} on ${cov.date}`,
          detail: `Assigned to cover ${brandName} · ${proc.name} on ${cov.date} but is not working that day.`,
          employeeId: cov.employeeId,
          processId: cov.processId,
        });
      }
    }
  }

  for (const emp of state.employees) {
    const ownProcs = idx.empProcs.get(emp.id) ?? [];
    for (const date of idx.days) {
      const key = cellKey(emp.id, date);
      if (state.roster[key] !== 'W') {
        continue;
      }
      const ownLoad = ownProcs.filter((p) => fastOperatesOn(p, date, idx)).length;
      const covLoad = idx.coversByEmpDate.get(key)?.length ?? 0;
      const load = ownLoad + covLoad;
      if (load > state.settings.maxLoad) {
        out.push({
          id: `rule:Workload:${emp.id}:${date}`,
          severity: 'rule',
          category: 'Workload',
          title: `${emp.name}: overloaded on ${date}`,
          detail: `Handling ${load} processes on ${date} (limit ${state.settings.maxLoad}).`,
          employeeId: emp.id,
        });
      }
    }
  }

  const seenLeaveIssues = new Set<string>();
  for (const leave of state.leaves) {
    if (!idx.daySet.has(leave.date)) {
      continue;
    }
    const actual = state.roster[cellKey(leave.employeeId, leave.date)];
    if (actual !== leave.type) {
      const id = `mandatory:Leave:${leave.employeeId}:${leave.date}`;
      if (!seenLeaveIssues.has(id)) {
        seenLeaveIssues.add(id);
        const empName = idx.empById.get(leave.employeeId)?.name ?? leave.employeeId;
        out.push({
          id,
          severity: 'mandatory',
          category: 'Leave',
          title: `Approved ${leave.type} overridden for ${empName} on ${leave.date}`,
          detail: `Roster shows ${actual ?? 'empty'} instead of immutable approved ${leave.type}.`,
          employeeId: leave.employeeId,
        });
      }
    }
  }
}

/**
 * Validate a roster state across mandatory, rule, preference, and info tiers.
 * Never silently hides violations; returns issues sorted mandatory -> info.
 */
export function validate(state: AppState): Issue[] {
  const idx = buildValidateIndex(state);
  const issues: Issue[] = [];

  validateProcesses(state, idx, issues);
  validateEmployees(state, idx, issues);
  validateCoversAndLeaves(state, idx, issues);

  return issues.sort(
    (a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || a.id.localeCompare(b.id),
  );
}
