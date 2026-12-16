import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { daysOf, parseAppState } from '@/domain';
import type { AppState } from '@/domain';
import { computeFairnessReport, generate, optimise, scoreRoster, validate } from '@/engine';

function makeOptState(overrides: Partial<AppState> = {}): AppState {
  const days = daysOf('2027-01');
  const roster: Record<string, 'W' | 'WO'> = {};
  // E01 works 2027-01-01..2027-01-31 with WO on Jan 4 (Mon, wk2) and Jan 17 (Sun, wk3)
  // -> Jan 5..Jan 16 is a 12-day consecutive working streak (rule violation)!
  for (const d of days) {
    const off =
      d === '2027-01-04' || d === '2027-01-17' || d === '2027-01-24' || d === '2027-01-31';
    roster[`E01|${d}`] = off ? 'WO' : 'W';
    roster[`E02|${d}`] =
      d === '2027-01-08' || d === '2027-01-15' || d === '2027-01-22' || d === '2027-01-29'
        ? 'WO'
        : 'W';
  }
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
        name: 'Streaker',
        podId: 'POD1',
        weeklyOffs: 1,
        preferredOffDays: [0],
        allocations: ['P01'],
      },
      {
        id: 'E02',
        name: 'Cover',
        podId: 'POD1',
        weeklyOffs: 1,
        preferredOffDays: [5],
        allocations: ['P01'],
      },
    ],
    holidays: [{ date: '2027-01-01', name: 'New Year' }],
    leaves: [],
    roster,
    locked: {},
    covers: [],
    settings: { maxLoad: 4, maxConsecutive: 6, allowCrossPod: true },
    status: 'Draft',
    ...overrides,
  };
}

describe('optimise and fairness metrics', () => {
  it('eliminates consecutive streak rule violations via local search swaps without creating mandatory issues', () => {
    const state = makeOptState();
    const beforeIssues = validate(state);
    expect(beforeIssues.some((i) => i.severity === 'rule' && i.title.includes('consecutive'))).toBe(
      true,
    );

    const snap = structuredClone(state);
    const optimised = optimise(state, 11);
    expect(state).toEqual(snap);

    const afterIssues = validate(optimised);
    expect(afterIssues.filter((i) => i.severity === 'mandatory')).toEqual([]);
    expect(afterIssues.filter((i) => i.severity === 'rule')).toEqual([]);
    expect(scoreRoster(optimised)).toBeLessThan(scoreRoster(state));
  });

  it('never overwrites locked cells or leaves during local search and is deterministic', () => {
    const state = makeOptState({
      locked: { 'E01|2027-01-04': true, 'E01|2027-01-17': true },
      leaves: [{ employeeId: 'E02', date: '2027-01-11', type: 'L' }],
      roster: {
        ...makeOptState().roster,
        'E02|2027-01-11': 'L',
      },
    });
    const run1 = optimise(state, 11);
    const run2 = optimise(state, 11);

    expect(JSON.stringify(run1)).toBe(JSON.stringify(run2));
    expect(run1.roster['E01|2027-01-04']).toBe('WO');
    expect(run1.roster['E01|2027-01-17']).toBe('WO');
    expect(run1.roster['E02|2027-01-11']).toBe('L');
    expect(validate(run1).filter((i) => i.severity === 'mandatory')).toEqual([]);
  });

  it('computes fairness metrics and eliminates rule/streak warnings on data/sample-2027-01.json', () => {
    const sample = parseAppState(
      JSON.parse(readFileSync(join(process.cwd(), 'data/sample-2027-01.json'), 'utf8')),
    );
    const base = generate(sample, 11);
    const optimised = optimise(base, 11);

    const optIssues = validate(optimised);
    const mandatory = optIssues.filter((i) => i.severity === 'mandatory');
    const rule = optIssues.filter((i) => i.severity === 'rule');
    const streakWarnings = rule.filter((i) => i.title.includes('consecutive'));

    expect(mandatory).toEqual([]);
    expect(streakWarnings).toEqual([]);
    expect(rule.length).toBeLessThanOrEqual(
      validate(base).filter((i) => i.severity === 'rule').length,
    );

    const report = computeFairnessReport(optimised);
    expect(report.employees).toHaveLength(34);
    expect(report.backupCoverSpread).toBeGreaterThanOrEqual(0);
    expect(report.holidayWorkSpread).toBeGreaterThanOrEqual(0);
    expect(report.weekendOffSpread).toBeGreaterThanOrEqual(0);
  }, 15_000);

  it('never expands an existing mandatory coverage gap to fix a rule or preference issue', () => {
    const days = daysOf('2027-01');
    const roster: Record<string, 'W' | 'WO'> = {};
    // E01 has WO on Jan 10 (deficit 1: 0/1) and W on Jan 8 (already deficit 1: 1/2).
    // Moving WO Jan 10 -> Jan 8 fixes the Jan 2..9 streak (-1 rule) while keeping 1 Coverage issue,
    // yet increases total missing slots from 2 (Jan 8: 1/2 + Jan 10: 0/1) if Jan 8 becomes 0/2
    // and Jan 9..16 stays valid — use Jan 8 dateMin=3 so deficit increases 3 -> 4!
    for (const d of days) {
      roster[`E01|${d}`] =
        d === '2027-01-10' || d === '2027-01-17' || d === '2027-01-24' || d === '2027-01-31'
          ? 'WO'
          : 'W';
    }
    const state = makeOptState({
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
          calendar: { days: [5], phOff: false }, // Operates only Fridays (2027-01-08, etc.)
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
          allocations: ['P01', 'P02'],
        },
      ],
      roster,
      locked: { 'E01|2027-01-17': true, 'E01|2027-01-24': true, 'E01|2027-01-31': true },
    });

    const beforeMissing = validate(state)
      .filter((i) => i.category === 'Coverage')
      .reduce((s, i) => s + (i.dates ?? []).reduce((dSum, g) => dSum + (g.need - g.have), 0), 0);

    const out = optimise(state, 11);
    const afterMissing = validate(out)
      .filter((i) => i.category === 'Coverage')
      .reduce((s, i) => s + (i.dates ?? []).reduce((dSum, g) => dSum + (g.need - g.have), 0), 0);

    expect(afterMissing).toBeLessThanOrEqual(beforeMissing);
    expect(out.roster['E01|2027-01-08']).toBe('W');
  });

  it('rebalances auto covers to reduce backupCoverSpread when spread exceeds 1', () => {
    const days = daysOf('2027-01');
    const roster: Record<string, 'W' | 'WO'> = {};
    for (const d of days) {
      roster[`E01|${d}`] =
        d === '2027-01-05' || d === '2027-01-06' || d === '2027-01-07' ? 'WO' : 'W';
      roster[`E02|${d}`] = 'W';
      roster[`E03|${d}`] = 'W';
    }
    const state = makeOptState({
      processes: [
        {
          id: 'P01',
          brandId: 'B01',
          name: 'CS',
          calendar: { days: [1, 2, 3, 4, 5], phOff: true },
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
      ],
      employees: [
        {
          id: 'E01',
          name: 'Lead',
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
          allocations: ['P02'],
        },
        {
          id: 'E03',
          name: 'BackupB',
          podId: 'POD1',
          weeklyOffs: 0,
          preferredOffDays: [],
          allocations: ['P02'],
        },
      ],
      roster,
      // E02 holds all 3 auto covers while E03 holds 0 -> spread = 3
      covers: [
        { employeeId: 'E02', date: '2027-01-05', processId: 'P01', origin: 'auto' },
        { employeeId: 'E02', date: '2027-01-06', processId: 'P01', origin: 'auto' },
        { employeeId: 'E02', date: '2027-01-07', processId: 'P01', origin: 'auto' },
      ],
    });

    expect(computeFairnessReport(state).backupCoverSpread).toBe(3);
    const out = optimise(state, 11);
    expect(computeFairnessReport(out).backupCoverSpread).toBeLessThan(3);
  });

  it('still optimises preference issues when an unfixable rule issue exists', () => {
    const days = daysOf('2027-01');
    const roster: Record<string, 'W' | 'WO'> = {};
    for (const d of days) {
      // E01 works P01, prefers Sun (0) off, has WO on Fri Jan 8 in wk2 (non-preferred!)
      // and locked WOs on Jan 14 (Thu), Jan 20 (Wed), Jan 26 (Tue) -> max streak <= 6 everywhere!
      roster[`E01|${d}`] =
        d === '2027-01-08' || d === '2027-01-14' || d === '2027-01-20' || d === '2027-01-26'
          ? 'WO'
          : 'W';
      roster[`E02|${d}`] =
        d === '2027-01-06' || d === '2027-01-13' || d === '2027-01-21' || d === '2027-01-28'
          ? 'WO'
          : 'W';
      roster[`E03|${d}`] = 'WO';
    }
    const state = makeOptState({
      employees: [
        {
          id: 'E01',
          name: 'PrefGuy',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [0],
          allocations: ['P01'],
        },
        {
          id: 'E02',
          name: 'Buddy',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [3],
          allocations: ['P01'],
        },
        // Unfixable rule issue: unassigned employee E03
        {
          id: 'E03',
          name: 'Unassigned',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [],
          allocations: [],
        },
      ],
      roster,
      locked: { 'E01|2027-01-14': true, 'E01|2027-01-20': true, 'E01|2027-01-26': true },
    });

    // E01 has ONLY a preference issue (no streak rule issue); moving Jan 8 -> Jan 10 keeps streak Jan 1..13?
    // Wait: Jan 2..9 = 8 days if Jan 8 moves to Jan 10! Make wk1 end on Jan 3 WO so Jan 4..9 = 6 days!
    state.roster['E01|2027-01-03'] = 'WO';
    state.locked['E01|2027-01-03'] = true;

    expect(validate(state).some((i) => i.severity === 'rule' && i.employeeId === 'E01')).toBe(
      false,
    );
    expect(validate(state).some((i) => i.severity === 'preference' && i.employeeId === 'E01')).toBe(
      true,
    );
    const out = optimise(state, 11);
    expect(out.roster['E01|2027-01-10']).toBe('WO');
    expect(out.roster['E01|2027-01-08']).toBe('W');
  });
});
