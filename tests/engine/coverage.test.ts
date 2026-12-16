import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { daysOf, parseAppState } from '@/domain';
import type { AppState } from '@/domain';
import { findBackupCandidates, generate, requirement, resolveCoverage, workersOn } from '@/engine';

function makeCoverageState(overrides: Partial<AppState> = {}): AppState {
  return {
    schemaVersion: 1,
    month: '2027-01',
    pods: [
      { id: 'POD1', name: 'Atlas', leadId: 'E01' },
      { id: 'POD2', name: 'Beacon', leadId: 'E03' },
    ],
    brands: [
      { id: 'B01', name: 'Lumen', podId: 'POD1' },
      { id: 'B02', name: 'Kaffa', podId: 'POD1' },
      { id: 'B03', name: 'Threadly', podId: 'POD2' },
    ],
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
        name: 'ACC',
        calendar: { days: [1, 2, 3, 4, 5], phOff: true },
        minStaff: 1,
        dayMin: {},
        dateMin: {},
        shift: 'Evening',
      },
      {
        id: 'P03',
        brandId: 'B02',
        name: 'CS',
        calendar: { days: [1, 2, 3, 4, 5], phOff: true },
        minStaff: 1,
        dayMin: {},
        dateMin: {},
        shift: 'Day',
      },
      {
        id: 'P04',
        brandId: 'B03',
        name: 'CS',
        calendar: { days: [1, 2, 3, 4, 5], phOff: true },
        minStaff: 1,
        dayMin: {},
        dateMin: {},
        shift: 'Night',
      },
    ],
    employees: [
      {
        id: 'E01',
        name: 'Primary',
        podId: 'POD1',
        weeklyOffs: 1,
        preferredOffDays: [],
        allocations: ['P01'],
      },
      {
        id: 'E02',
        name: 'SameBrandBackup',
        podId: 'POD1',
        weeklyOffs: 0,
        preferredOffDays: [],
        allocations: ['P02'],
      },
      {
        id: 'E03',
        name: 'SamePodBackup',
        podId: 'POD1',
        weeklyOffs: 0,
        preferredOffDays: [],
        allocations: ['P03'],
      },
      {
        id: 'E04',
        name: 'NightOtherPod',
        podId: 'POD2',
        weeklyOffs: 0,
        preferredOffDays: [],
        allocations: ['P04'],
      },
    ],
    holidays: [],
    leaves: [{ employeeId: 'E01', date: '2027-01-04', type: 'L' }],
    roster: {
      'E01|2027-01-04': 'L',
      'E02|2027-01-04': 'W',
      'E03|2027-01-04': 'W',
      'E04|2027-01-04': 'W',
    },
    locked: {},
    covers: [],
    settings: { maxLoad: 4, maxConsecutive: 6, allowCrossPod: true },
    status: 'Draft',
    ...overrides,
  };
}

describe('resolveCoverage and generate', () => {
  it('ranks same-brand ahead of same-pod, blocks Night clash, and allows Day+Evening', () => {
    const state = makeCoverageState();
    const cands = findBackupCandidates(state, state.processes[0]!, '2027-01-04');

    // E02 works Evening on B01 (same brand, Day+Evening allowed) -> eligible & first
    // E03 works Day on B02 (same pod) -> eligible & second
    // E04 works Night on POD2 -> ineligible due to Night shift clash
    expect(cands[0]?.employee.id).toBe('E02');
    expect(cands[0]?.eligible).toBe(true);
    expect(cands[0]?.sameBrand).toBe(true);
    expect(cands[1]?.employee.id).toBe('E03');
    expect(cands[1]?.eligible).toBe(true);
    expect(cands[1]?.samePod).toBe(true);

    const nightCand = cands.find((c) => c.employee.id === 'E04');
    expect(nightCand?.eligible).toBe(false);
    expect(nightCand?.reasons.some((r) => r.includes('shift'))).toBe(true);
  });

  it('respects maxLoad, allowCrossPod=false, and balances covers across equal candidates', () => {
    const restricted = makeCoverageState({
      settings: { maxLoad: 1, maxConsecutive: 6, allowCrossPod: false },
    });
    const candsRestricted = findBackupCandidates(
      restricted,
      restricted.processes[0]!,
      '2027-01-04',
    );
    // E04 is cross-pod -> excluded when allowCrossPod=false; E02/E03 already have load=1 === maxLoad
    expect(candsRestricted.find((c) => c.employee.id === 'E04')).toBeUndefined();
    expect(candsRestricted.every((c) => !c.eligible)).toBe(true);

    // Equal same-pod candidates: E03 already covered once this month, so E05 gets picked next
    const balanced = makeCoverageState({
      employees: [
        {
          id: 'E01',
          name: 'Primary',
          podId: 'POD1',
          weeklyOffs: 0,
          preferredOffDays: [],
          allocations: ['P01'],
        },
        {
          id: 'E03',
          name: 'BackupA',
          podId: 'POD1',
          weeklyOffs: 0,
          preferredOffDays: [],
          allocations: ['P03'],
        },
        {
          id: 'E05',
          name: 'BackupB',
          podId: 'POD1',
          weeklyOffs: 0,
          preferredOffDays: [],
          allocations: ['P03'],
        },
      ],
      leaves: [{ employeeId: 'E01', date: '2027-01-05', type: 'L' }],
      roster: {
        'E01|2027-01-04': 'W',
        'E03|2027-01-04': 'W',
        'E05|2027-01-04': 'W',
        'E01|2027-01-05': 'L',
        'E03|2027-01-05': 'W',
        'E05|2027-01-05': 'W',
      },
      covers: [{ employeeId: 'E03', date: '2027-01-04', processId: 'P02', origin: 'auto' }],
    });
    const out = resolveCoverage(balanced, ['2027-01-05'], false);
    const cov = out.covers.find((c) => c.date === '2027-01-05' && c.processId === 'P01');
    expect(cov?.employeeId).toBe('E05');
  });

  it('preserves manual covers and locked cells while remaining pure', () => {
    const state = makeCoverageState({
      roster: {
        'E01|2027-01-04': 'L',
        'E02|2027-01-04': 'W',
        'E03|2027-01-04': 'W',
        'E03|2027-01-05': 'WO',
      },
      locked: { 'E03|2027-01-05': true },
      covers: [{ employeeId: 'E03', date: '2027-01-04', processId: 'P01', origin: 'manual' }],
    });
    const snap = structuredClone(state);
    const next = generate(state, 11);

    expect(state).toEqual(snap);
    expect(next.roster['E03|2027-01-05']).toBe('WO');
    expect(next.covers.some((c) => c.origin === 'manual' && c.employeeId === 'E03')).toBe(true);
  });

  it('generates data/sample-2027-01.json deterministically with 0 mandatory coverage gaps', () => {
    const sample = parseAppState(
      JSON.parse(readFileSync(join(process.cwd(), 'data/sample-2027-01.json'), 'utf8')),
    );
    const run1 = generate(sample, 11);
    const run2 = generate(sample, 11);

    expect(JSON.stringify(run1)).toBe(JSON.stringify(run2));

    const days = daysOf(sample.month);
    for (const proc of run1.processes) {
      for (const date of days) {
        const req = requirement(proc, date, run1.holidays);
        if (req > 0) {
          const w = workersOn(run1, proc, date);
          expect(w.total).toBeGreaterThanOrEqual(req);
        }
      }
    }
  });

  it('covers every weekly off on a 365-day single-resource brand via same-pod backup', () => {
    const state = makeCoverageState({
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
          name: 'BackupPool',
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
          name: 'Solo',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [0],
          allocations: ['P01'],
        },
        {
          id: 'E02',
          name: 'PodMateA',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [2],
          allocations: ['P02'],
        },
        {
          id: 'E03',
          name: 'PodMateB',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [4],
          allocations: ['P02'],
        },
      ],
      leaves: [],
      roster: {},
    });

    const out = generate(state, 11);
    const soloOffs = daysOf(state.month).filter((d) => out.roster[`E01|${d}`] === 'WO');
    expect(soloOffs.length).toBeGreaterThanOrEqual(4);
    for (const d of daysOf(state.month)) {
      expect(workersOn(out, out.processes[0]!, d).total).toBeGreaterThanOrEqual(1);
    }
  });

  it('never lets high monthlyCovers invert sameBrand, samePod, or lower load tiers', () => {
    const existingCovers = Array.from({ length: 15 }, (_, i) => ({
      employeeId: 'E02',
      date: `2027-01-${String(i + 10).padStart(2, '0')}`,
      processId: 'P02',
      origin: 'auto' as const,
    }));
    const state = makeCoverageState({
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
          name: 'ACC',
          calendar: { days: [1, 2, 3, 4, 5], phOff: true },
          minStaff: 1,
          dayMin: {},
          dateMin: {},
          shift: 'Day',
        },
        {
          id: 'P04',
          brandId: 'B03',
          name: 'CS',
          calendar: { days: [1, 2, 3, 4, 5], phOff: true },
          minStaff: 1,
          dayMin: {},
          dateMin: {},
          shift: 'Day',
        },
      ],
      covers: existingCovers,
    });

    const cands = findBackupCandidates(state, state.processes[0]!, '2027-01-04', 11);
    // E02 (sameBrand, 15 covers) must still outrank E03 (samePod, 0 covers) and E04 (cross-pod, 0 covers)
    expect(cands.map((c) => c.employee.id)).toEqual(['E02', 'E03', 'E04']);
  });

  it('rotates final tie-breaks across seeds for identical eligible candidates', () => {
    const state = makeCoverageState({
      employees: [
        {
          id: 'E01',
          name: 'Primary',
          podId: 'POD1',
          weeklyOffs: 0,
          preferredOffDays: [],
          allocations: ['P01'],
        },
        {
          id: 'E02',
          name: 'BackupA',
          podId: 'POD1',
          weeklyOffs: 0,
          preferredOffDays: [],
          allocations: ['P03'],
        },
        {
          id: 'E03',
          name: 'BackupB',
          podId: 'POD1',
          weeklyOffs: 0,
          preferredOffDays: [],
          allocations: ['P03'],
        },
      ],
      roster: {
        'E01|2027-01-04': 'L',
        'E02|2027-01-04': 'W',
        'E03|2027-01-04': 'W',
      },
    });
    const winners = new Set<string>();
    for (let s = 1; s <= 12; s++) {
      const top = findBackupCandidates(state, state.processes[0]!, '2027-01-04', s)[0];
      if (top) winners.add(top.employee.id);
    }
    expect(winners).toEqual(new Set(['E02', 'E03']));
  });

  it('clears only targetDates auto covers while keeping other dates and manual covers intact', () => {
    const state = makeCoverageState({
      roster: {
        'E01|2027-01-04': 'L',
        'E02|2027-01-04': 'W',
        'E03|2027-01-04': 'W',
        'E01|2027-01-05': 'L',
        'E02|2027-01-05': 'W',
        'E03|2027-01-05': 'W',
      },
      covers: [
        { employeeId: 'E03', date: '2027-01-04', processId: 'P01', origin: 'auto' },
        { employeeId: 'E03', date: '2027-01-05', processId: 'P01', origin: 'auto' },
        { employeeId: 'E02', date: '2027-01-05', processId: 'P03', origin: 'manual' },
      ],
    });
    const out = resolveCoverage(state, ['2027-01-05'], true, 11);
    expect(
      out.covers.some(
        (c) => c.date === '2027-01-04' && c.employeeId === 'E03' && c.origin === 'auto',
      ),
    ).toBe(true);
    expect(
      out.covers.some(
        (c) => c.date === '2027-01-05' && c.employeeId === 'E02' && c.origin === 'manual',
      ),
    ).toBe(true);
    expect(
      out.covers.some(
        (c) => c.date === '2027-01-05' && c.employeeId === 'E03' && c.origin === 'auto',
      ),
    ).toBe(false);
  });

  it('is idempotent when regenerating an already generated state without edits', () => {
    const sample = parseAppState(
      JSON.parse(readFileSync(join(process.cwd(), 'data/sample-2027-01.json'), 'utf8')),
    );
    const once = generate(sample, 11);
    const twice = generate(once, 11);
    expect(JSON.stringify(twice)).toBe(JSON.stringify(once));
  });
});
