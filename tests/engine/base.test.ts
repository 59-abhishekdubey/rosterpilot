import { describe, expect, it } from 'vitest';
import type { AppState } from '@/domain';
import { deriveBaseSchedule } from '@/engine/base';

function makeState(overrides: Partial<AppState> = {}): AppState {
  return {
    schemaVersion: 1,
    month: '2027-01',
    pods: [{ id: 'POD1', name: 'Atlas', leadId: 'E01' }],
    brands: [{ id: 'B01', name: 'Urban Weave', podId: 'POD1' }],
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
      {
        id: 'P02',
        brandId: 'B01',
        name: 'NDR',
        calendar: { days: [1, 2, 3, 4, 5, 6], phOff: true },
        minStaff: 1,
        dayMin: {},
        dateMin: {},
        shift: 'Day',
      },
    ],
    employees: [
      {
        id: 'E01',
        name: '365 + SunOff Worker',
        podId: 'POD1',
        weeklyOffs: 1,
        preferredOffDays: [],
        allocations: ['P01', 'P02'],
      },
      {
        id: 'E02',
        name: 'SunOff Only Worker',
        podId: 'POD1',
        weeklyOffs: 1,
        preferredOffDays: [],
        allocations: ['P02'],
      },
      {
        id: 'E03',
        name: 'Unallocated Worker',
        podId: 'POD1',
        weeklyOffs: 1,
        preferredOffDays: [],
        allocations: [],
      },
    ],
    holidays: [
      { date: '2027-01-01', name: "New Year's Day" },
      { date: '2027-01-03', name: 'Sunday Holiday' },
    ],
    leaves: [
      { employeeId: 'E01', date: '2027-01-01', type: 'L' },
      { employeeId: 'E02', date: '2027-01-04', type: 'CO' },
    ],
    roster: {
      'E01|2027-01-01': 'W',
      'E01|2027-01-04': 'WO',
      'E02|2027-01-05': 'W',
    },
    locked: {
      'E01|2027-01-01': true,
      'E01|2027-01-04': true,
    },
    covers: [],
    settings: { maxLoad: 4, maxConsecutive: 6, allowCrossPod: true },
    status: 'Draft',
    ...overrides,
  };
}

describe('deriveBaseSchedule', () => {
  it('derives W, WO, and PH from allocated process calendars rather than a fixed employee calendar', () => {
    const state = makeState();
    const roster = deriveBaseSchedule(state);

    // 2027-01-01 is Friday & PH: E02 (phOff: true) gets PH; E03 (no alloc) gets PH
    expect(roster['E02|2027-01-01']).toBe('PH');
    expect(roster['E03|2027-01-01']).toBe('PH');

    // 2027-01-03 is Sunday & PH: E01 (has 365 P01) gets W; E02 (Sun off & phOff) gets PH
    expect(roster['E01|2027-01-03']).toBe('W');
    expect(roster['E02|2027-01-03']).toBe('PH');

    // 2027-01-10 is regular Sunday (non-holiday): E01 gets W, E02 gets WO, E03 gets WO
    expect(roster['E01|2027-01-10']).toBe('W');
    expect(roster['E02|2027-01-10']).toBe('WO');
    expect(roster['E03|2027-01-10']).toBe('WO');
  });

  it('gives approved L/CO leaves priority even over locked cells, while preserving non-leave locked cells', () => {
    const state = makeState();
    const roster = deriveBaseSchedule(state);

    // E01|2027-01-01 was locked as 'W', but leave 'L' must win
    expect(roster['E01|2027-01-01']).toBe('L');
    // E02|2027-01-04 has CO leave
    expect(roster['E02|2027-01-04']).toBe('CO');
    // E01|2027-01-04 is locked as 'WO' without leave -> preserved
    expect(roster['E01|2027-01-04']).toBe('WO');
  });

  it('does not mutate input state and supports deriving a target subset of dates', () => {
    const state = makeState();
    const snapshot = structuredClone(state);
    const partial = deriveBaseSchedule(state, ['2027-01-04']);

    expect(state).toEqual(snapshot);
    expect(partial['E01|2027-01-04']).toBe('WO');
    expect(partial['E02|2027-01-04']).toBe('CO');
    // Existing unlocked cell on 2027-01-05 remains untouched when only 2027-01-04 is derived
    expect(partial['E02|2027-01-05']).toBe('W');
  });
});
