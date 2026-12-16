import { describe, expect, it } from 'vitest';
import type { AppState } from '@/domain';
import { daysOf, weeksOf } from '@/domain';
import { deriveBaseSchedule } from '@/engine/base';
import { placeWeeklyOffs } from '@/engine/weeklyOff';

function makeBaseState(overrides: Partial<AppState> = {}): AppState {
  return {
    schemaVersion: 1,
    month: '2027-01',
    pods: [{ id: 'POD1', name: 'Atlas', leadId: 'E01' }],
    brands: [{ id: 'B01', name: 'Lumen', podId: 'POD1' }],
    processes: [
      {
        id: 'P01',
        brandId: 'B01',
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
        id: 'E01',
        name: 'Aarav',
        podId: 'POD1',
        weeklyOffs: 1,
        preferredOffDays: [6], // Saturday
        allocations: ['P01'],
      },
      {
        id: 'E02',
        name: 'Diya',
        podId: 'POD1',
        weeklyOffs: 1,
        preferredOffDays: [0], // Sunday
        allocations: ['P01'],
      },
    ],
    holidays: [],
    leaves: [],
    roster: {},
    locked: {},
    covers: [],
    settings: { maxLoad: 4, maxConsecutive: 6, allowCrossPod: true },
    status: 'Draft',
    ...overrides,
  };
}

describe('placeWeeklyOffs', () => {
  it('prorates partial edge weeks (3 days -> 0 offs for 1/wk, 2/wk -> 1 off) and places 1 off in full weeks', () => {
    const s1 = makeBaseState();
    const base1 = deriveBaseSchedule(s1);
    const out1 = placeWeeklyOffs(s1, base1, 11);

    const wks = weeksOf(daysOf('2027-01'));
    // Week 1 of 2027-01 has 3 days (Fri-Sun): round(3 * 1 / 7) = 0
    expect(wks[0]?.filter((d) => out1[`E01|${d}`] === 'WO')).toHaveLength(0);
    // Full weeks 2..5 (7 days each): 1 WO per week
    for (const wk of wks.slice(1)) {
      expect(wk.filter((d) => out1[`E01|${d}`] === 'WO')).toHaveLength(1);
    }

    // With 2 weeklyOffs/wk: round(3 * 2 / 7) = 1 in Week 1
    const s2 = makeBaseState({
      employees: [
        {
          id: 'E01',
          name: 'Aarav',
          podId: 'POD1',
          weeklyOffs: 2,
          preferredOffDays: [],
          allocations: ['P01'],
        },
        {
          id: 'E02',
          name: 'Diya',
          podId: 'POD1',
          weeklyOffs: 2,
          preferredOffDays: [],
          allocations: ['P01'],
        },
      ],
    });
    const out2 = placeWeeklyOffs(s2, deriveBaseSchedule(s2), 11);
    expect(wks[0]?.filter((d) => out2[`E01|${d}`] === 'WO')).toHaveLength(1);
    expect(wks[1]?.filter((d) => out2[`E01|${d}`] === 'WO')).toHaveLength(2);
  });

  it('prefers days that avoid coverage deficits and honour preferredOffDays', () => {
    const state = makeBaseState();
    const out = placeWeeklyOffs(state, deriveBaseSchedule(state), 11);
    const fullWeek = weeksOf(daysOf('2027-01'))[1] ?? [];

    // E01 prefers Saturday (2027-01-09), E02 prefers Sunday (2027-01-10)
    expect(out['E01|2027-01-09']).toBe('WO');
    expect(out['E02|2027-01-10']).toBe('WO');
    // They should not both take the same day off when minStaff=1
    for (const d of fullWeek) {
      const working = ['E01', 'E02'].filter((id) => out[`${id}|${d}`] === 'W').length;
      expect(working).toBeGreaterThanOrEqual(1);
    }
  });

  it('does not count CO as consuming the weekly WO quota and never overwrites locked cells', () => {
    const state = makeBaseState({
      leaves: [{ employeeId: 'E01', date: '2027-01-05', type: 'CO' }],
      roster: { 'E01|2027-01-09': 'W' },
      locked: { 'E01|2027-01-09': true },
    });
    const base = deriveBaseSchedule(state);
    const out = placeWeeklyOffs(state, base, 11);
    const week2 = weeksOf(daysOf('2027-01'))[1] ?? [];

    expect(out['E01|2027-01-05']).toBe('CO');
    // Locked W on 2027-01-09 must stay W even though Saturday is E01's preferred off
    expect(out['E01|2027-01-09']).toBe('W');
    // E01 still gets 1 WO in week 2 in addition to the CO day
    expect(week2.filter((d) => out[`E01|${d}`] === 'WO')).toHaveLength(1);
  });

  it('is pure and deterministic for identical inputs and seed', () => {
    const state = makeBaseState();
    const base = deriveBaseSchedule(state);
    const baseCopy = { ...base };

    const a = placeWeeklyOffs(state, base, 11);
    const b = placeWeeklyOffs(state, base, 11);

    expect(a).toEqual(b);
    expect(base).toEqual(baseCopy);
  });

  it('rotates pick order across seeds and months when colleagues share the same preferred off day', () => {
    const state = makeBaseState({
      employees: [
        {
          id: 'E01',
          name: 'Aarav',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [6],
          allocations: ['P01'],
        },
        {
          id: 'E02',
          name: 'Diya',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [6],
          allocations: ['P01'],
        },
      ],
    });
    const base = deriveBaseSchedule(state);
    const satWinners = new Set<string>();
    for (let s = 1; s <= 12; s++) {
      const out = placeWeeklyOffs(state, base, s);
      if (out['E01|2027-01-09'] === 'WO') satWinners.add('E01');
      if (out['E02|2027-01-09'] === 'WO') satWinners.add('E02');
    }

    // Different seeds rotate which colleague gets first pick for Saturday
    expect(satWinners).toEqual(new Set(['E01', 'E02']));
  });

  it('uses monthly PH and cover fairness to give higher-load staff priority regardless of seed', () => {
    // Test both E01 having higher load and E02 having higher load under the same seed:
    // whichever colleague has higher PH + cover load must win the competing Saturday.
    const e2Higher = makeBaseState({
      holidays: [{ date: '2027-01-01', name: 'New Year' }],
      covers: [{ employeeId: 'E02', date: '2027-01-02', processId: 'P01', origin: 'manual' }],
      employees: [
        {
          id: 'E01',
          name: 'Aarav',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [6],
          allocations: ['P01'],
        },
        {
          id: 'E02',
          name: 'Diya',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [6],
          allocations: ['P01'],
        },
      ],
      roster: { 'E01|2027-01-01': 'WO' },
      locked: { 'E01|2027-01-01': true },
    });
    const out2 = placeWeeklyOffs(e2Higher, deriveBaseSchedule(e2Higher), 11);
    expect(out2['E02|2027-01-09']).toBe('WO');
    expect(out2['E01|2027-01-09']).toBe('W');

    const e1Higher = makeBaseState({
      holidays: [{ date: '2027-01-01', name: 'New Year' }],
      covers: [{ employeeId: 'E01', date: '2027-01-02', processId: 'P01', origin: 'manual' }],
      employees: [
        {
          id: 'E01',
          name: 'Aarav',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [6],
          allocations: ['P01'],
        },
        {
          id: 'E02',
          name: 'Diya',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [6],
          allocations: ['P01'],
        },
      ],
      roster: { 'E02|2027-01-01': 'WO' },
      locked: { 'E02|2027-01-01': true },
    });
    const out1 = placeWeeklyOffs(e1Higher, deriveBaseSchedule(e1Higher), 11);
    expect(out1['E01|2027-01-09']).toBe('WO');
    expect(out1['E02|2027-01-09']).toBe('W');
  });

  it('avoids placing WO on a date where the employee holds a manual cover assignment', () => {
    const state = makeBaseState({
      covers: [{ employeeId: 'E01', date: '2027-01-09', processId: 'P01', origin: 'manual' }],
    });
    const out = placeWeeklyOffs(state, deriveBaseSchedule(state), 11);
    // Even though Saturday 2027-01-09 is E01's preferredOffDay, E01 stays working to honour manual cover
    expect(out['E01|2027-01-09']).toBe('W');
    const week2 = weeksOf(daysOf('2027-01'))[1] ?? [];
    expect(week2.filter((d) => out[`E01|${d}`] === 'WO')).toHaveLength(1);
  });

  it('subtracts locked WO from weekly quota and preserves PH without counting it as WO', () => {
    const state = makeBaseState({
      holidays: [{ date: '2027-01-06', name: 'Midweek PH' }],
      processes: [
        {
          id: 'P01',
          brandId: 'B01',
          name: 'CS',
          calendar: { days: [0, 1, 2, 3, 4, 5, 6], phOff: true },
          minStaff: 1,
          dayMin: {},
          dateMin: {},
          shift: 'Day',
        },
      ],
      roster: { 'E01|2027-01-04': 'WO' },
      locked: { 'E01|2027-01-04': true },
    });
    const out = placeWeeklyOffs(state, deriveBaseSchedule(state), 11);
    const week2 = weeksOf(daysOf('2027-01'))[1] ?? [];

    expect(out['E01|2027-01-06']).toBe('PH');
    expect(out['E02|2027-01-06']).toBe('PH');
    // E01 already had 1 locked WO in week 2, so no second WO is placed
    expect(week2.filter((d) => out[`E01|${d}`] === 'WO')).toHaveLength(1);
    // E02 still receives 1 WO in week 2 (PH does not satisfy WO quota)
    expect(week2.filter((d) => out[`E02|${d}`] === 'WO')).toHaveLength(1);
  });

  it('avoids forward drift from previous week off and spreads pod-mates off days', () => {
    const state = makeBaseState({
      processes: [
        {
          id: 'P01',
          brandId: 'B01',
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
          id: 'E01',
          name: 'Aarav',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [],
          allocations: ['P01'],
        },
        {
          id: 'E02',
          name: 'Diya',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [],
          allocations: ['P01'],
        },
        {
          id: 'E03',
          name: 'Rohan',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [],
          allocations: ['P01'],
        },
      ],
      // Force E01 off on 2027-01-04 (Monday, mi=0) in week 2
      roster: { 'E01|2027-01-04': 'WO' },
      locked: { 'E01|2027-01-04': true },
    });
    const out = placeWeeklyOffs(state, deriveBaseSchedule(state), 11);
    // In week 3, E01's prevOff was Mon (mi=0), so Mon 2027-01-11 gets -12 drift bonus (unless pod-mate took it)
    const week3 = weeksOf(daysOf('2027-01'))[2] ?? [];
    const e1Off = week3.find((d) => out[`E01|${d}`] === 'WO');
    expect(e1Off).toBeDefined();
    // Should not drift to late weekend when early week days are available
    expect(['2027-01-11', '2027-01-12', '2027-01-13']).toContain(e1Off);

    // Also verify partial final week in 2027-03 (Mar 29-31 = 3 days -> 0 offs for weeklyOffs=1)
    const marState = makeBaseState({ month: '2027-03' });
    const marOut = placeWeeklyOffs(marState, deriveBaseSchedule(marState), 11);
    const marWeeks = weeksOf(daysOf('2027-03'));
    expect(marWeeks[marWeeks.length - 1]?.filter((d) => marOut[`E01|${d}`] === 'WO')).toHaveLength(
      0,
    );
  });
});
