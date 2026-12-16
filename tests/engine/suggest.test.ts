import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseAppState } from '@/domain';
import type { AppState } from '@/domain';
import { findSwapOptions, generate, suggestFixes } from '@/engine';

function makeSuggestState(overrides: Partial<AppState> = {}): AppState {
  return {
    schemaVersion: 1,
    month: '2027-01',
    pods: [
      { id: 'POD1', name: 'Atlas', leadId: 'E01' },
      { id: 'POD2', name: 'Beacon', leadId: 'E04' },
    ],
    brands: [
      { id: 'B01', name: 'Urban Weave', podId: 'POD1' },
      { id: 'B02', name: 'Sipwell', podId: 'POD1' },
      { id: 'B03', name: 'Kaffa', podId: 'POD2' },
    ],
    processes: [
      {
        id: 'P01',
        brandId: 'B01',
        name: 'CS',
        calendar: { days: [0, 1, 2, 3, 4, 5, 6], phOff: false },
        minStaff: 1,
        dayMin: {},
        dateMin: { '2027-01-06': 0 },
        shift: 'Day',
      },
      {
        id: 'P02',
        brandId: 'B01',
        name: 'ACC',
        calendar: { days: [1, 2, 3, 4, 5, 6], phOff: true },
        minStaff: 1,
        dayMin: {},
        dateMin: {},
        shift: 'Day',
      },
      {
        id: 'P03',
        brandId: 'B02',
        name: 'CS',
        calendar: { days: [1, 2, 3, 4, 5, 6], phOff: true },
        minStaff: 1,
        dayMin: {},
        dateMin: {},
        shift: 'Day',
      },
      {
        id: 'P04',
        brandId: 'B03',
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
        id: 'E01',
        name: 'Solo',
        podId: 'POD1',
        weeklyOffs: 1,
        preferredOffDays: [],
        allocations: ['P01'],
      },
      {
        id: 'E02',
        name: 'SameBrand',
        podId: 'POD1',
        weeklyOffs: 1,
        preferredOffDays: [],
        allocations: ['P02'],
      },
      {
        id: 'E03',
        name: 'SamePod',
        podId: 'POD1',
        weeklyOffs: 1,
        preferredOffDays: [],
        allocations: ['P03'],
      },
      {
        id: 'E04',
        name: 'OtherPod',
        podId: 'POD2',
        weeklyOffs: 1,
        preferredOffDays: [],
        allocations: ['P04'],
      },
    ],
    holidays: [],
    leaves: [],
    roster: {
      'E01|2027-01-05': 'WO',
      'E01|2027-01-06': 'W',
      'E02|2027-01-05': 'W',
      'E02|2027-01-06': 'W',
      'E03|2027-01-05': 'W',
      'E03|2027-01-06': 'W',
      'E04|2027-01-05': 'W',
      'E04|2027-01-06': 'W',
    },
    locked: {},
    covers: [],
    settings: { maxLoad: 4, maxConsecutive: 6, allowCrossPod: true },
    status: 'Draft',
    ...overrides,
  };
}

describe('suggestFixes and findSwapOptions', () => {
  it('returns empty list when requirement is met, process is closed, or processId is unknown', () => {
    const state = makeSuggestState({
      roster: {
        'E01|2027-01-05': 'W',
        'E02|2027-01-05': 'W',
        'E03|2027-01-05': 'W',
        'E04|2027-01-05': 'W',
      },
    });
    expect(suggestFixes(state, 'P01', '2027-01-05')).toEqual([]);
    expect(suggestFixes(state, 'P02', '2027-01-03')).toEqual([]);
    expect(suggestFixes(state, 'UNKNOWN', '2027-01-05')).toEqual([]);
  });

  it('ranks backup covers by brand/pod tier and ranks swapOff by highest net gap reduction first', () => {
    // E01 handles P01 (minStaff=1 on Jan 5, dateMin=0 on Jan 6) -> swap gives net reduction 1 (1 -> 0).
    // E05 handles P01 + P05 + P06 (all open Jan 5, P05/P06 closed Jan 6; E05 is WO on Jan 5, W on Jan 6)
    //Wait: with E01+E05 on P01, make P01 need 2 on Jan 5 (gap=2) and 1 on Jan 6 (still met when one swaps),
    // and E05 also solo on P05 (gap=1 on Jan 5, closed Jan 6) -> E05 swap reduces gaps 3 -> 1 (net -2),
    // while E01 swap reduces gaps 3 -> 2 (net -1)!
    const state = makeSuggestState({
      processes: [
        {
          id: 'P01',
          brandId: 'B01',
          name: 'CS',
          calendar: { days: [0, 1, 2, 3, 4, 5, 6], phOff: false },
          minStaff: 1,
          dayMin: {},
          dateMin: { '2027-01-06': 1 },
          shift: 'Day',
        },
        {
          id: 'P02',
          brandId: 'B01',
          name: 'ACC',
          calendar: { days: [1, 2, 3, 4, 5, 6], phOff: true },
          minStaff: 1,
          dayMin: {},
          dateMin: {},
          shift: 'Day',
        },
        {
          id: 'P03',
          brandId: 'B02',
          name: 'CS',
          calendar: { days: [1, 2, 3, 4, 5, 6], phOff: true },
          minStaff: 1,
          dayMin: {},
          dateMin: {},
          shift: 'Day',
        },
        {
          id: 'P04',
          brandId: 'B03',
          name: 'CS',
          calendar: { days: [1, 2, 3, 4, 5, 6], phOff: true },
          minStaff: 1,
          dayMin: {},
          dateMin: {},
          shift: 'Day',
        },
        {
          id: 'P05',
          brandId: 'B01',
          name: 'NDR',
          calendar: { days: [0, 1, 2, 3, 4, 5, 6], phOff: false },
          minStaff: 2,
          dayMin: {},
          dateMin: { '2027-01-06': 0 },
          shift: 'Day',
        },
      ],
      employees: [
        {
          id: 'E01',
          name: 'Solo',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [],
          allocations: ['P01'],
        },
        {
          id: 'E02',
          name: 'SameBrand',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [],
          allocations: ['P02'],
        },
        {
          id: 'E03',
          name: 'SamePod',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [],
          allocations: ['P03'],
        },
        {
          id: 'E04',
          name: 'OtherPod',
          podId: 'POD2',
          weeklyOffs: 1,
          preferredOffDays: [],
          allocations: ['P04'],
        },
        {
          id: 'E05',
          name: 'MultiGap',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [],
          allocations: ['P01', 'P05'],
        },
      ],
      roster: {
        'E01|2027-01-05': 'WO',
        'E01|2027-01-06': 'W',
        'E02|2027-01-05': 'W',
        'E02|2027-01-06': 'W',
        'E03|2027-01-05': 'W',
        'E03|2027-01-06': 'W',
        'E04|2027-01-05': 'W',
        'E04|2027-01-06': 'W',
        'E05|2027-01-05': 'WO',
        'E05|2027-01-06': 'W',
      },
    });
    const snap = structuredClone(state);
    const fixes = suggestFixes(state, 'P01', '2027-01-05', 11);
    expect(state).toEqual(snap);

    const coverIds = fixes.filter((f) => f.kind === 'cover').map((f) => f.employeeId);
    expect(coverIds).toEqual(['E02', 'E03', 'E04']);

    const swapIds = fixes.filter((f) => f.kind === 'swapOff').map((f) => f.employeeId);
    // E05 reduces gaps by 2 (P01+P05: 3 -> 1) ahead of E01 reducing by 1 (P01: 2 -> 1)
    expect(swapIds).toEqual(['E05', 'E01']);
  });

  it('never swaps from locked/leave cells or onto days with an active cover, leave, or lock, falling back to manual hint', () => {
    const base = makeSuggestState({
      employees: [
        {
          id: 'E01',
          name: 'Solo',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [],
          allocations: ['P01'],
        },
      ],
      roster: {
        'E01|2027-01-05': 'WO',
        'E01|2027-01-06': 'W',
      },
    });

    // Sanity check: unblocked swap exists on 2027-01-06
    expect(findSwapOptions(base, base.processes[0]!, '2027-01-05')).toHaveLength(1);

    // 1. Target day `to` (2027-01-06) has an active cover
    const withToCover = makeSuggestState({
      ...base,
      covers: [{ employeeId: 'E01', date: '2027-01-06', processId: 'P02', origin: 'auto' }],
    });
    expect(findSwapOptions(withToCover, withToCover.processes[0]!, '2027-01-05')).toEqual([]);

    // 2. Target day `to` (2027-01-06) has a leave/CO record
    const withToLeave = makeSuggestState({
      ...base,
      leaves: [{ employeeId: 'E01', date: '2027-01-06', type: 'CO' }],
    });
    expect(findSwapOptions(withToLeave, withToLeave.processes[0]!, '2027-01-05')).toEqual([]);

    // 3. Target day `to` (2027-01-06) is locked
    const withToLocked = makeSuggestState({
      ...base,
      locked: { 'E01|2027-01-06': true },
    });
    expect(findSwapOptions(withToLocked, withToLocked.processes[0]!, '2027-01-05')).toEqual([]);

    // 4. Source day `from` (2027-01-05) is locked -> falls back to manual hint
    const withFromLocked = makeSuggestState({
      ...base,
      locked: { 'E01|2027-01-05': true },
    });
    const fixes = suggestFixes(withFromLocked, 'P01', '2027-01-05');
    expect(fixes).toHaveLength(1);
    expect(fixes[0]?.kind).toBe('manual');
  });

  it('proposes same-pod backup fixes when E15 is marked on leave on 2027-01-13 in sample-2027-01.json', () => {
    const sample = parseAppState(
      JSON.parse(readFileSync(join(process.cwd(), 'data/sample-2027-01.json'), 'utf8')),
    );
    const generated = generate(sample, 11);
    const withLeave: AppState = {
      ...generated,
      leaves: [...generated.leaves, { employeeId: 'E15', date: '2027-01-13', type: 'L' }],
      roster: { ...generated.roster, 'E15|2027-01-13': 'L' },
    };

    const csFixes = suggestFixes(withLeave, 'P16', '2027-01-13');
    const ndrFixes = suggestFixes(withLeave, 'P17', '2027-01-13');

    expect(csFixes.some((f) => f.kind === 'cover')).toBe(true);
    expect(ndrFixes.some((f) => f.kind === 'cover')).toBe(true);
    const e15Pod = withLeave.employees.find((e) => e.id === 'E15')?.podId;
    const firstCsCover = csFixes.find((f) => f.kind === 'cover');
    if (firstCsCover && firstCsCover.kind === 'cover') {
      const backupEmp = withLeave.employees.find((e) => e.id === firstCsCover.employeeId);
      expect(backupEmp?.podId).toBe(e15Pod);
    }
  });
});
