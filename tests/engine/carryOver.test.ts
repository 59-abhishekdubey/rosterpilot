import { describe, expect, it } from 'vitest';
import { cellKey, daysOf, parseAppState } from '@/domain';
import { computeCarryOverStreaks, generate, optimise, prepareNextMonth, validate } from '@/engine';
import sampleJson from '../../data/sample-2027-01.json';

describe('Multi-month carry-over streaks', () => {
  it('computes trailing consecutive W days per employee and propagates them via prepareNextMonth', () => {
    const base = generate(parseAppState(sampleJson), 11);
    const days = daysOf(base.month);
    const roster = { ...base.roster };
    for (let i = days.length - 5; i < days.length; i++) {
      roster[cellKey('E01', days[i]!)] = 'W';
    }
    roster[cellKey('E01', days[days.length - 6]!)] = 'WO';

    const state = { ...base, roster };
    const streaks = computeCarryOverStreaks(state);
    expect(streaks.E01).toBe(5);

    const feb = prepareNextMonth(state, '2027-02');
    expect(feb.month).toBe('2027-02');
    expect(feb.carryOverStreaks?.E01).toBe(5);
    expect(Object.keys(feb.roster)).toHaveLength(0);
    expect(Object.keys(feb.locked)).toHaveLength(0);
  });

  it('flags cross-month consecutive working streaks in validate() when carryOver + early W exceeds maxConsecutive', () => {
    const base = parseAppState(sampleJson);
    const feb = prepareNextMonth(base, '2027-02');
    const generated = generate({ ...feb, carryOverStreaks: { E01: 5 } }, 11);

    const forcedRoster = {
      ...generated.roster,
      [cellKey('E01', '2027-02-01')]: 'W' as const,
      [cellKey('E01', '2027-02-02')]: 'W' as const,
    };
    const issues = validate({ ...generated, roster: forcedRoster });
    const crossMonthIssue = issues.find(
      (i) => i.employeeId === 'E01' && i.category === 'Rule' && i.detail.includes('previous month'),
    );
    expect(crossMonthIssue).toBeDefined();

    // Resetting Day 1 to WO avoids the cross-month violation.
    const clean = validate({
      ...generated,
      roster: {
        ...forcedRoster,
        [cellKey('E01', '2027-02-01')]: 'WO' as const,
      },
    });
    expect(clean.some((i) => i.id === crossMonthIssue!.id)).toBe(false);

    // Skipping a month (Jan -> Mar) resets carryOverStreaks to empty even with trailing Jan work.
    const janWithTrailingWork = {
      ...base,
      roster: { [cellKey('E01', '2027-01-31')]: 'W' as const },
    };
    const mar = prepareNextMonth(janWithTrailingWork, '2027-03');
    expect(mar.carryOverStreaks).toEqual({});

    // carryOver >= maxConsecutive + 1 (e.g. 7 trailing days + Day 1 W) still emits a rule violation.
    const extremeRoster = {
      ...generated.roster,
      [cellKey('E01', '2027-02-01')]: 'W' as const,
    };
    const extremeIssues = validate({
      ...generated,
      carryOverStreaks: { E01: 7 },
      roster: extremeRoster,
    });
    expect(
      extremeIssues.some(
        (i) =>
          i.employeeId === 'E01' && i.category === 'Rule' && i.detail.includes('previous month'),
      ),
    ).toBe(true);
  });

  it('repairs a cross-month carry-over streak in optimise() via week-0 swap without mandatory gaps', () => {
    const days = daysOf('2027-02');
    const roster: Record<string, 'W' | 'WO'> = {};
    for (const d of days) {
      roster[cellKey('E1', d)] = 'W';
      roster[cellKey('E2', d)] = 'W';
    }
    // Put E1 WO late in week 1 (Sat Feb 6) while carryOver=5 forces overflow on Tue Feb 2,
    // plus one WO per subsequent Mon-Sun week so only the carry-over streak violates maxConsecutive=6.
    roster[cellKey('E1', '2027-02-06')] = 'WO';
    roster[cellKey('E1', '2027-02-12')] = 'WO';
    roster[cellKey('E1', '2027-02-18')] = 'WO';
    roster[cellKey('E1', '2027-02-24')] = 'WO';
    roster[cellKey('E2', '2027-02-07')] = 'WO';
    roster[cellKey('E2', '2027-02-14')] = 'WO';
    roster[cellKey('E2', '2027-02-21')] = 'WO';
    roster[cellKey('E2', '2027-02-28')] = 'WO';

    const state = {
      schemaVersion: 1 as const,
      month: '2027-02',
      pods: [{ id: 'POD1', name: 'Core', leadId: 'E1' }],
      brands: [{ id: 'B1', name: 'Brand 1', podId: 'POD1' }],
      processes: [
        {
          id: 'P1',
          brandId: 'B1',
          name: 'CS',
          calendar: { days: [0, 1, 2, 3, 4, 5, 6], phOff: false },
          minStaff: 1,
          dayMin: {},
          dateMin: {},
          shift: 'Day' as const,
        },
      ],
      employees: [
        {
          id: 'E1',
          name: 'Emp 1',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [],
          allocations: ['P1'],
        },
        {
          id: 'E2',
          name: 'Emp 2',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [],
          allocations: ['P1'],
        },
      ],
      holidays: [],
      leaves: [],
      roster,
      locked: {},
      covers: [],
      carryOverStreaks: { E1: 5 },
      settings: { maxLoad: 2, maxConsecutive: 6, allowCrossPod: false },
      status: 'Draft' as const,
    };

    const beforeIssues = validate(state);
    expect(
      beforeIssues.some((i) => i.employeeId === 'E1' && i.detail.includes('previous month')),
    ).toBe(true);

    const repaired = optimise(state, 11);
    const repairedIssues = validate(repaired);
    expect(repairedIssues.filter((i) => i.severity === 'mandatory')).toHaveLength(0);
    expect(
      repairedIssues.some((i) => i.employeeId === 'E1' && i.detail.includes('previous month')),
    ).toBe(false);
  });
});
