import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { daysOf, parseAppState } from '@/domain';
import type { AppState } from '@/domain';
import { generate, validate } from '@/engine';

function baseValidState(overrides: Partial<AppState> = {}): AppState {
  const state: AppState = {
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
        preferredOffDays: [0],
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
    holidays: [],
    leaves: [],
    roster: {},
    locked: {},
    covers: [],
    settings: { maxLoad: 4, maxConsecutive: 6, allowCrossPod: true },
    status: 'Draft',
    ...overrides,
  };
  return state;
}

describe('validate', () => {
  it('flags zero-staff and understaffed-by-design processes as mandatory', () => {
    const state = baseValidState({
      processes: [
        {
          id: 'P01',
          brandId: 'B01',
          name: 'CS',
          calendar: { days: [1, 2, 3, 4, 5], phOff: true },
          minStaff: 2,
          dayMin: {},
          dateMin: {},
          shift: 'Day',
        },
        {
          id: 'P02',
          brandId: 'B01',
          name: 'NDR',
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
          name: 'Aarav',
          podId: 'POD1',
          weeklyOffs: 0,
          preferredOffDays: [],
          allocations: ['P01'],
        },
      ],
    });
    const issues = validate(generate(state, 11));
    expect(issues.some((i) => i.severity === 'mandatory' && i.processId === 'P02')).toBe(true);
    expect(
      issues.some(
        (i) => i.severity === 'mandatory' && i.processId === 'P01' && i.category === 'Allocation',
      ),
    ).toBe(true);
  });

  it('flags coverage gaps, broken covers, and Night/Day same-day clashes as mandatory while allowing Day+Evening', () => {
    const state = baseValidState({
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
          name: 'EveningSupport',
          calendar: { days: [1, 2, 3, 4, 5], phOff: true },
          minStaff: 1,
          dayMin: {},
          dateMin: {},
          shift: 'Evening',
        },
        {
          id: 'P03',
          brandId: 'B01',
          name: 'NightOps',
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
          name: 'DayAndEvening',
          podId: 'POD1',
          weeklyOffs: 0,
          preferredOffDays: [],
          allocations: ['P01', 'P02'],
        },
        {
          id: 'E02',
          name: 'NightClash',
          podId: 'POD1',
          weeklyOffs: 0,
          preferredOffDays: [],
          allocations: ['P01', 'P03'],
        },
      ],
      roster: {
        'E01|2027-01-04': 'WO',
        'E02|2027-01-04': 'WO',
      },
      covers: [{ employeeId: 'E01', date: '2027-01-04', processId: 'P03', origin: 'manual' }],
    });
    const issues = validate(state);

    // Day+Evening on E01 must NOT trigger a mandatory shift clash
    expect(
      issues.some(
        (i) => i.severity === 'mandatory' && i.category === 'Shift' && i.employeeId === 'E01',
      ),
    ).toBe(false);
    // Day+Night on E02 MUST trigger mandatory shift clash
    expect(
      issues.some(
        (i) => i.severity === 'mandatory' && i.category === 'Shift' && i.employeeId === 'E02',
      ),
    ).toBe(true);
    // Broken cover on E01 (status WO on 2027-01-04) MUST trigger mandatory Cover issue
    expect(
      issues.some(
        (i) => i.severity === 'mandatory' && i.category === 'Cover' && i.employeeId === 'E01',
      ),
    ).toBe(true);
    // Coverage gap on P03 (0/1 on 2027-01-04) MUST trigger mandatory Coverage issue with dates
    const covGap = issues.find(
      (i) => i.severity === 'mandatory' && i.category === 'Coverage' && i.processId === 'P03',
    );
    expect(covGap).toBeDefined();
    expect(
      covGap?.dates?.some((d) => d.date === '2027-01-04' && d.have === 0 && d.need === 1),
    ).toBe(true);
  });

  it('flags missing weekly-off quota (even with CO), max consecutive streak (exempting partial week 1), overload, and Night->Day rest as rule issues', () => {
    const days = daysOf('2027-01');
    const fullWorkRoster: Record<string, 'W' | 'WO' | 'CO'> = {};
    for (const d of days) {
      fullWorkRoster[`E01|${d}`] = 'W';
    }
    // Give E01 a CO in week 2 (2027-01-04..10) -> CO breaks streak in week 2,
    // does NOT satisfy WO quota, and still leaves a >6 streak in weeks 3-5
    fullWorkRoster['E01|2027-01-05'] = 'CO';

    const state = baseValidState({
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
          name: 'NightOps',
          calendar: { days: [2], phOff: false },
          minStaff: 1,
          dayMin: {},
          dateMin: {},
          shift: 'Night',
        },
      ],
      employees: [
        {
          id: 'E01',
          name: 'Overworked',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [],
          allocations: ['P01'],
        },
      ],
      leaves: [{ employeeId: 'E01', date: '2027-01-05', type: 'CO' }],
      roster: fullWorkRoster,
      covers: [{ employeeId: 'E01', date: '2027-01-12', processId: 'P02', origin: 'manual' }],
      settings: { maxLoad: 1, maxConsecutive: 6, allowCrossPod: true },
    });

    const issues = validate(state);
    expect(issues.some((i) => i.severity === 'rule' && i.title.includes('weekly off'))).toBe(true);
    expect(issues.some((i) => i.severity === 'rule' && i.title.includes('consecutive'))).toBe(true);
    expect(issues.some((i) => i.severity === 'rule' && i.category === 'Workload')).toBe(true);
    expect(issues.some((i) => i.severity === 'rule' && i.title.includes('Night'))).toBe(true);
  });

  it('produces 0 mandatory issues on generated data/sample-2027-01.json and sorts mandatory -> info', () => {
    const sample = parseAppState(
      JSON.parse(readFileSync(join(process.cwd(), 'data/sample-2027-01.json'), 'utf8')),
    );
    const generated = generate(sample, 11);
    const issues = validate(generated);

    const mandatory = issues.filter((i) => i.severity === 'mandatory');
    expect(mandatory).toEqual([]);
    expect(issues.some((i) => i.severity === 'info' && i.category === 'Backup')).toBe(true);

    const rank = { mandatory: 0, rule: 1, preference: 2, info: 3 };
    for (let i = 1; i < issues.length; i++) {
      expect(rank[issues[i]!.severity]).toBeGreaterThanOrEqual(rank[issues[i - 1]!.severity]);
    }
    for (const issue of issues) {
      expect(issue.detail.trim().length).toBeGreaterThan(10);
    }
  });

  it('exempts leading partial-week-1 streak and detects preference mismatch, unassigned staff, overridden leave, cover shift clash, and orphan cover', () => {
    const days = daysOf('2027-01');
    const leadRoster: Record<string, 'W' | 'WO'> = {};
    for (const d of days) {
      // Leading 8-day streak 2027-01-01..2027-01-08, then off on Jan 9 (Sat) and every Sat after
      leadRoster[`E01|${d}`] =
        d === '2027-01-09' || d === '2027-01-16' || d === '2027-01-23' || d === '2027-01-30'
          ? 'WO'
          : 'W';
    }
    // E01 prefers Sunday (0), so placing WO on Saturdays triggers Preference mismatch
    const state = baseValidState({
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
          name: 'NightOps',
          calendar: { days: [1, 2, 3, 4, 5], phOff: true },
          minStaff: 0,
          dayMin: {},
          dateMin: {},
          shift: 'Night',
        },
      ],
      employees: [
        {
          id: 'E01',
          name: 'Aarav',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [0],
          allocations: ['P01'],
        },
        {
          id: 'E02',
          name: 'Unassigned',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [],
          allocations: [],
        },
      ],
      leaves: [{ employeeId: 'E01', date: '2027-01-04', type: 'L' }],
      roster: leadRoster,
      covers: [
        // Day worker E01 covering NightOps on 2027-01-05 -> cover-induced shift clash
        { employeeId: 'E01', date: '2027-01-05', processId: 'P02', origin: 'manual' },
        // Orphan cover referencing non-existent employee
        { employeeId: 'E99', date: '2027-01-05', processId: 'P01', origin: 'manual' },
      ],
    });

    const issues = validate(state);
    // Leading 8-day streak starting 2027-01-01 (Friday) must be exempt
    expect(issues.some((i) => i.id.includes('streak:2027-01-01'))).toBe(false);
    // Preference mismatch
    expect(issues.some((i) => i.severity === 'preference' && i.employeeId === 'E01')).toBe(true);
    // Unassigned employee
    expect(
      issues.some(
        (i) => i.severity === 'rule' && i.category === 'Allocation' && i.employeeId === 'E02',
      ),
    ).toBe(true);
    // Overridden approved leave
    expect(
      issues.some(
        (i) => i.severity === 'mandatory' && i.category === 'Leave' && i.employeeId === 'E01',
      ),
    ).toBe(true);
    // Cover-induced shift clash
    expect(
      issues.some(
        (i) => i.severity === 'mandatory' && i.category === 'Shift' && i.employeeId === 'E01',
      ),
    ).toBe(true);
    // Orphan broken cover
    expect(
      issues.some(
        (i) => i.severity === 'mandatory' && i.category === 'Cover' && i.employeeId === 'E99',
      ),
    ).toBe(true);
    // Zero-staff process with maxNeed=0 (P02) must NOT emit no-staff mandatory issue
    expect(issues.some((i) => i.id === 'mandatory:Allocation:P02:no-staff')).toBe(false);
  });
});
