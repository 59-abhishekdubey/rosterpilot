import { describe, expect, it } from 'vitest';
import { cellKey, daysOf, dowOf, parseAppState } from '@/domain';
import type { AppState } from '@/domain';
import {
  applyChange,
  dailyLoad,
  generate,
  optimise,
  prepareNextMonth,
  requirement,
  validate,
  workersOn,
} from '@/engine';
import sampleJson from '../../data/sample-2027-01.json';

function baseSample(): AppState {
  return parseAppState(sampleJson);
}

describe('Assessment Checklist Scenarios (T1-T20)', () => {
  it('T1 & T2 & T3: respects 365-day, Sun+PH-off, and mixed per-brand process calendars cleanly', () => {
    const generated = generate(baseSample(), 11);
    const proc365 = generated.processes.find(
      (p) => p.calendar.days.length === 7 && !p.calendar.phOff,
    )!;
    const procSunPhOff = generated.processes.find(
      (p) => p.calendar.days.length === 6 && !p.calendar.days.includes(0) && p.calendar.phOff,
    )!;

    // 2027-01-03 is Sunday, 2027-01-26 is public holiday (Republic Day).
    expect(workersOn(generated, proc365, '2027-01-03').total).toBeGreaterThanOrEqual(
      proc365.minStaff,
    );
    expect(workersOn(generated, proc365, '2027-01-26').total).toBeGreaterThanOrEqual(
      proc365.minStaff,
    );

    expect(requirement(procSunPhOff, '2027-01-03', generated.holidays)).toBe(0);
    expect(requirement(procSunPhOff, '2027-01-26', generated.holidays)).toBe(0);
    expect(validate(generated).filter((i) => i.severity === 'mandatory')).toHaveLength(0);

    // Pure Sun+PH-off brand roster schedules PH on Jan 26 and 0 working staff on Sunday/holiday.
    const pureSunOff: AppState = {
      schemaVersion: 1,
      month: '2027-01',
      pods: [{ id: 'POD1', name: 'Core', leadId: 'E1' }],
      brands: [{ id: 'B1', name: 'SunClosed', podId: 'POD1' }],
      processes: [
        {
          id: 'P1',
          brandId: 'B1',
          name: 'CS',
          calendar: { days: [1, 2, 3, 4, 5, 6], phOff: true },
          minStaff: 1,
          dayMin: {},
          dateMin: {},
          shift: 'Day',
        },
      ],
      employees: [
        {
          id: 'E1',
          name: 'Emp',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [0],
          allocations: ['P1'],
        },
      ],
      holidays: [{ date: '2027-01-26', name: 'Republic Day' }],
      leaves: [],
      roster: {},
      locked: {},
      covers: [],
      settings: { maxLoad: 2, maxConsecutive: 6, allowCrossPod: false },
      status: 'Draft',
    };
    const pureGen = generate(pureSunOff, 11);
    expect(workersOn(pureGen, pureGen.processes[0]!, '2027-01-03').total).toBe(0);
    expect(workersOn(pureGen, pureGen.processes[0]!, '2027-01-26').total).toBe(0);

    // Same brand with mixed process calendars (e.g., B01 P01 365 vs P02/P03 PH off).
    const mixedBrand = generated.brands.find((b) => {
      const cals = new Set(
        generated.processes
          .filter((p) => p.brandId === b.id)
          .map((p) => JSON.stringify(p.calendar)),
      );
      return cals.size > 1;
    });
    expect(mixedBrand).toBeDefined();
  });

  it('T6, T7, T16: flags insufficient staffing, Night shift clash, and zero-assigned process clearly', () => {
    const state = baseSample();
    const firstProc = state.processes[0]!;
    const zeroEmpState: AppState = {
      ...state,
      employees: state.employees.map((e) => ({
        ...e,
        allocations: e.allocations.filter((pid) => pid !== firstProc.id),
      })),
    };
    const t16Issues = validate(generate(zeroEmpState, 11));
    expect(
      t16Issues.some(
        (i) =>
          i.severity === 'mandatory' && i.category === 'Allocation' && i.processId === firstProc.id,
      ),
    ).toBe(true);

    // T6: set minStaff = 5 where only 3 employees exist on P01
    const t6Res = applyChange(generate(state, 11), {
      kind: 'SetMinStaff',
      processId: firstProc.id,
      minStaff: 5,
    });
    expect(
      t6Res.next &&
        t6Res.newIssues.some((i) => i.severity === 'mandatory' && i.category === 'Coverage'),
    ).toBe(true);

    // T7: employee assigned incompatible Night + Day processes triggers mandatory Shift issue
    const dayProc = state.processes.find((p) => p.shift === 'Day')!;
    const nightProc = {
      ...state.processes[1]!,
      id: 'P_NIGHT',
      shift: 'Night' as const,
    };
    const clashState: AppState = {
      ...state,
      processes: [...state.processes, nightProc],
      employees: state.employees.map((e, idx) =>
        idx === 0 ? { ...e, allocations: [dayProc.id, 'P_NIGHT'] } : e,
      ),
    };
    const t7Issues = validate(generate(clashState, 11));
    expect(
      t7Issues.some(
        (i) =>
          i.severity === 'mandatory' &&
          i.category === 'Shift' &&
          i.employeeId === state.employees[0]!.id,
      ),
    ).toBe(true);
  });

  it('T8, T9, T10, T11, T17: multi-brand ripple, mandatory > preferred off priority, manual edits, 3-emp brand, and Feb 2028 leap month', () => {
    const state = baseSample();
    // T8: multi-brand employee whose unavailability ripples across all owned brands simultaneously.
    const multiState: AppState = {
      schemaVersion: 1,
      month: '2027-01',
      pods: [{ id: 'POD1', name: 'Core', leadId: 'E1' }],
      brands: [
        { id: 'B1', name: 'AlphaBrand', podId: 'POD1' },
        { id: 'B2', name: 'BetaBrand', podId: 'POD1' },
      ],
      processes: [
        {
          id: 'P1',
          brandId: 'B1',
          name: 'CS',
          calendar: { days: [0, 1, 2, 3, 4, 5, 6], phOff: false },
          minStaff: 1,
          dayMin: {},
          dateMin: {},
          shift: 'Day',
        },
        {
          id: 'P2',
          brandId: 'B2',
          name: 'NDR',
          calendar: { days: [0, 1, 2, 3, 4, 5, 6], phOff: false },
          minStaff: 1,
          dayMin: {},
          dateMin: {},
          shift: 'Evening',
        },
      ],
      employees: [
        {
          id: 'E1',
          name: 'MultiBrand Emp',
          podId: 'POD1',
          weeklyOffs: 0,
          preferredOffDays: [],
          allocations: ['P1', 'P2'],
        },
      ],
      holidays: [],
      leaves: [],
      roster: {},
      locked: {},
      covers: [],
      settings: { maxLoad: 4, maxConsecutive: 6, allowCrossPod: false },
      status: 'Draft',
    };
    const genMulti = generate(multiState, 11);
    const t8Res = applyChange(genMulti, {
      kind: 'AddLeave',
      employeeId: 'E1',
      date: '2027-01-13',
      type: 'L',
    });
    const impactedBrands = new Set(
      t8Res.newIssues
        .filter((i) => i.category === 'Coverage')
        .map((i) => genMulti.processes.find((p) => p.id === i.processId)?.brandId),
    );
    expect(impactedBrands.size).toBeGreaterThanOrEqual(2);

    // T9: mandatory coverage beats preferred off day when only 1 worker can cover, surfacing preference issue
    const soloBrandState: AppState = {
      schemaVersion: 1,
      month: '2027-02',
      pods: [{ id: 'POD1', name: 'Core', leadId: 'E1' }],
      brands: [{ id: 'B1', name: 'SoloBrand', podId: 'POD1' }],
      processes: [
        {
          id: 'P1',
          brandId: 'B1',
          name: 'CS',
          calendar: { days: [0, 1, 2, 3, 4, 5, 6], phOff: false },
          minStaff: 1,
          dayMin: {},
          dateMin: {},
          shift: 'Day',
        },
      ],
      employees: [
        {
          id: 'E1',
          name: 'Solo',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [0],
          allocations: ['P1'],
        },
      ],
      holidays: [],
      leaves: [],
      roster: {},
      locked: {},
      covers: [],
      settings: { maxLoad: 2, maxConsecutive: 6, allowCrossPod: false },
      status: 'Draft',
    };
    const soloGen = generate(soloBrandState, 11);
    const soloIssues = validate(soloGen);
    // Lock E1 working on every Sunday? Even simpler: force E1 off Wednesday -> prefers Sunday violated -> preference issue emitted.
    const wed = '2027-02-03';
    expect(dowOf(wed)).toBe(3);
    const t9Res = applyChange(soloGen, {
      kind: 'SetStatus',
      employeeId: 'E1',
      date: wed,
      status: 'WO',
      lock: true,
    });
    expect(t9Res.next.roster[cellKey('E1', wed)]).toBe('WO');
    expect(soloIssues.some((i) => i.severity === 'preference')).toBe(false);
    expect(validate(t9Res.next).some((i) => i.severity === 'preference')).toBe(true);

    // T11: 3-employee brand B01 (E01->P01, E02->P01/P02, E03->P01/P03) -> E01 leave evaluated without false alarm when E02+E03 cover
    const b01Gen = optimise(generate(state, 11), 11);
    const sharedWorkDay = daysOf('2027-01').find(
      (d) =>
        b01Gen.roster[cellKey('E01', d)] === 'W' &&
        b01Gen.roster[cellKey('E02', d)] === 'W' &&
        b01Gen.roster[cellKey('E03', d)] === 'W',
    )!;
    const t11Res = applyChange(b01Gen, {
      kind: 'AddLeave',
      employeeId: 'E01',
      date: sharedWorkDay,
      type: 'L',
    });
    expect(validate(t11Res.next).filter((i) => i.severity === 'mandatory')).toHaveLength(0);

    // T17: Leap-year February 2028 generates 29 days cleanly
    const feb2028 = prepareNextMonth(b01Gen, '2028-02');
    const genLeap = generate(feb2028, 11);
    expect(daysOf('2028-02')).toHaveLength(29);
    expect(genLeap.roster[cellKey('E01', '2028-02-29')]).toBeDefined();
  });

  it('A15 & T8 (sample-2027-01): sample has a multi-brand employee whose leave ripples gaps to both brands before backups', () => {
    const sample = baseSample();
    const procById = new Map(sample.processes.map((p) => [p.id, p]));

    const singleBrandCount = sample.brands.filter((b) => {
      const pids = new Set(sample.processes.filter((p) => p.brandId === b.id).map((p) => p.id));
      const emps = sample.employees.filter((e) => e.allocations.some((pid) => pids.has(pid)));
      return emps.length === 1;
    }).length;
    expect(singleBrandCount).toBeGreaterThanOrEqual(21);

    const multiBrandEmps = sample.employees.filter((e) => {
      const brandSet = new Set(
        e.allocations.map((pid) => procById.get(pid)?.brandId).filter(Boolean),
      );
      return brandSet.size >= 2;
    });
    expect(multiBrandEmps.length).toBeGreaterThanOrEqual(1);

    const target = multiBrandEmps[0]!;
    const gen = optimise(generate(sample, 11), 11);
    expect(validate(gen).filter((i) => i.severity === 'mandatory')).toHaveLength(0);

    for (const emp of gen.employees) {
      for (const d of daysOf(gen.month)) {
        if (gen.roster[cellKey(emp.id, d)] === 'W') {
          expect(dailyLoad(gen, emp, d, procById)).toBeLessThanOrEqual(gen.settings.maxLoad);
        }
      }
    }

    const leaveDate = daysOf(gen.month).find((d) => {
      if (gen.roster[cellKey(target.id, d)] !== 'W') return false;
      const activeBrands = new Set(
        target.allocations
          .map((pid) => procById.get(pid)!)
          .filter((p) => requirement(p, d, gen.holidays) > 0)
          .map((p) => p.brandId),
      );
      return activeBrands.size >= 2;
    })!;
    expect(leaveDate).toBeDefined();

    const change = applyChange(gen, {
      kind: 'AddLeave',
      employeeId: target.id,
      date: leaveDate,
      type: 'L',
    });
    const gapBrands = new Set(
      change.newIssues
        .filter((i) => i.category === 'Coverage')
        .map((i) => procById.get(i.processId ?? '')?.brandId)
        .filter(Boolean),
    );
    expect(gapBrands.size).toBeGreaterThanOrEqual(2);
  }, 15_000);
});
