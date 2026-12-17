import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseAppState } from '@/domain';
import type { AppState } from '@/domain';
import {
  applyChange,
  applyHolidayChange,
  createHistory,
  generate,
  pushHistory,
  undoHistory,
  validate,
} from '@/engine';

function makeChangeState(overrides: Partial<AppState> = {}): AppState {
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
        minStaff: 2,
        dayMin: {},
        dateMin: {},
        shift: 'Day',
      },
      {
        id: 'P02',
        brandId: 'B01',
        name: 'ACC',
        calendar: { days: [1, 2, 3, 4, 5, 6], phOff: true },
        minStaff: 1,
        dayMin: {},
        dateMin: { '2027-01-06': 0 },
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
      {
        id: 'E04',
        name: 'Backup',
        podId: 'POD1',
        weeklyOffs: 1,
        preferredOffDays: [],
        allocations: ['P02'],
      },
    ],
    holidays: [],
    leaves: [],
    roster: {
      'E01|2027-01-05': 'W',
      'E02|2027-01-05': 'W',
      'E03|2027-01-05': 'W',
      'E04|2027-01-05': 'WO',
      'E04|2027-01-06': 'W',
    },
    locked: {},
    covers: [],
    settings: { maxLoad: 4, maxConsecutive: 6, allowCrossPod: true },
    status: 'Draft',
    ...overrides,
  };
}

describe('applyChange and undo stack', () => {
  it('evaluates a 3-person brand with 1 absent as 0 coverage gaps when 2 remain working', () => {
    const state = makeChangeState();
    const res = applyChange(state, {
      kind: 'AddLeave',
      employeeId: 'E01',
      date: '2027-01-05',
      type: 'L',
    });

    expect(res.next.roster['E01|2027-01-05']).toBe('L');
    expect(
      res.newIssues.filter((i) => i.severity === 'mandatory' && i.category === 'Coverage'),
    ).toEqual([]);

    // Removing a second person drops P01 to 1/2 -> introduces 1 mandatory Coverage gap
    const res2 = applyChange(res.next, {
      kind: 'AddLeave',
      employeeId: 'E02',
      date: '2027-01-05',
      type: 'L',
    });
    expect(
      res2.newIssues.some(
        (i) => i.severity === 'mandatory' && i.category === 'Coverage' && i.processId === 'P01',
      ),
    ).toBe(true);
  });

  it('supports SetStatus, RemoveLeave, SetMinStaff, AssignCover, and SwapOff without mutating input state', () => {
    const state = makeChangeState();
    const snap = structuredClone(state);

    // SetStatus locks cell and creates a gap on P02 on 2027-01-05 if E04 already WO -> test SetMinStaff raising P02 to 2
    const minRes = applyChange(state, {
      kind: 'SetMinStaff',
      processId: 'P02',
      date: '2027-01-06',
      minStaff: 2,
    });
    expect(state).toEqual(snap);
    expect(minRes.newIssues.some((i) => i.category === 'Coverage' && i.processId === 'P02')).toBe(
      true,
    );

    // AssignCover resolves P02 gap on 2027-01-06 (E01 works W on 2027-01-06 after setting W)
    const withWork = applyChange(minRes.next, {
      kind: 'SetStatus',
      employeeId: 'E01',
      date: '2027-01-06',
      status: 'W',
    });
    const covRes = applyChange(withWork.next, {
      kind: 'AssignCover',
      employeeId: 'E01',
      processId: 'P02',
      date: '2027-01-06',
    });
    expect(covRes.resolved.some((i) => i.category === 'Coverage' && i.processId === 'P02')).toBe(
      true,
    );

    // SwapOff moves E04's WO from 2027-01-05 to 2027-01-06
    const swapRes = applyChange(state, {
      kind: 'SwapOff',
      employeeId: 'E04',
      from: '2027-01-05',
      to: '2027-01-06',
    });
    expect(swapRes.next.roster['E04|2027-01-05']).toBe('W');
    expect(swapRes.next.roster['E04|2027-01-06']).toBe('WO');

    // AddLeave then SetStatus cannot override immutable leave; RemoveLeave restores derived status
    const lvRes = applyChange(state, {
      kind: 'AddLeave',
      employeeId: 'E01',
      date: '2027-01-05',
      type: 'L',
    });
    const blockedSet = applyChange(lvRes.next, {
      kind: 'SetStatus',
      employeeId: 'E01',
      date: '2027-01-05',
      status: 'W',
    });
    expect(blockedSet.next.roster['E01|2027-01-05']).toBe('L');

    const remRes = applyChange(lvRes.next, {
      kind: 'RemoveLeave',
      employeeId: 'E01',
      date: '2027-01-05',
    });
    expect(remRes.next.leaves).toEqual([]);
    expect(remRes.next.roster['E01|2027-01-05']).toBe('W');
  });

  it('meets Phase 4 DoD on sample-2027-01.json: E15 leave 2027-01-13 creates 2 gaps (Urban Weave CS+NDR) with same-pod backups, and undo restores byte-identical state', () => {
    const sample = parseAppState(
      JSON.parse(readFileSync(join(process.cwd(), 'data/sample-2027-01.json'), 'utf8')),
    );
    const initial = generate(sample, 11);
    const initialJson = JSON.stringify(initial);
    const history0 = createHistory(initial);

    const change = applyChange(initial, {
      kind: 'AddLeave',
      employeeId: 'E15',
      date: '2027-01-13',
      type: 'L',
    });
    const history1 = pushHistory(history0, change.next);

    const newCovGaps = change.newIssues.filter(
      (i) => i.severity === 'mandatory' && i.category === 'Coverage',
    );
    expect(newCovGaps).toHaveLength(2);
    expect(newCovGaps.map((g) => g.processId).sort()).toEqual(['P16', 'P17']);

    const e15Pod = initial.employees.find((e) => e.id === 'E15')?.podId;
    for (const gap of newCovGaps) {
      const samePodFix = gap.suggestions?.find((s) => {
        if (s.kind !== 'cover') return false;
        return initial.employees.find((e) => e.id === s.employeeId)?.podId === e15Pod;
      });
      expect(samePodFix).toBeDefined();
    }

    // Undo restores byte-identical state
    const undone = undoHistory(history1);
    expect(JSON.stringify(undone.present)).toBe(initialJson);
    expect(validate(undone.present).filter((i) => i.severity === 'mandatory')).toEqual([]);
  });

  it('applyHolidayChange updates PH/W cells on old/new holiday dates and returns new/resolved issue diffs', () => {
    const sample = parseAppState(
      JSON.parse(readFileSync(join(process.cwd(), 'data/sample-2027-01.json'), 'utf8')),
    );
    const initial = generate(sample, 11);
    const history0 = createHistory(initial);

    // Move Republic Day (2027-01-26) -> 2027-01-20: old date reverts PH -> W for non-WO staff, new date becomes PH
    const changed = applyHolidayChange(initial, '2027-01-26', {
      date: '2027-01-20',
      name: 'Midweek Festival',
    });
    expect(changed.affectedDates).toEqual(['2027-01-26', '2027-01-20']);
    expect(changed.next.holidays.some((h) => h.date === '2027-01-26')).toBe(false);
    expect(
      changed.next.holidays.some((h) => h.date === '2027-01-20' && h.name === 'Midweek Festival'),
    ).toBe(true);
    expect(changed.next.roster['E15|2027-01-20']).toBe('PH');
    expect(changed.next.roster['E15|2027-01-26']).toBe('W');

    // Add a new holiday and then remove it cleanly
    const added = applyHolidayChange(initial, null, {
      date: '2027-01-18',
      name: 'State Day',
    });
    expect(added.next.roster['E15|2027-01-18']).toBe('PH');
    const removed = applyHolidayChange(added.next, '2027-01-18', null);
    expect(removed.next.roster['E15|2027-01-18']).toBe('W');

    // Out-of-month holiday edits must update holidays[] without writing out-of-month roster keys
    const outMonth = applyHolidayChange(initial, null, {
      date: '2027-02-15',
      name: 'Feb Holiday',
    });
    expect(outMonth.affectedDates).toEqual([]);
    expect(outMonth.next.roster['E15|2027-02-15']).toBeUndefined();
    expect(outMonth.next.holidays.some((h) => h.date === '2027-02-15')).toBe(true);

    const undone = undoHistory(pushHistory(history0, changed.next));
    expect(JSON.stringify(undone.present)).toBe(JSON.stringify(initial));
  });

  it('applyHolidayChange preserves locked cells, leaves, placed WOs, and prunes closed-process auto covers', () => {
    const base = makeChangeState({
      processes: [
        {
          id: 'P01',
          brandId: 'B01',
          name: 'CS365',
          calendar: { days: [0, 1, 2, 3, 4, 5, 6], phOff: false },
          minStaff: 1,
          dayMin: {},
          dateMin: {},
          shift: 'Day',
        },
        {
          id: 'P02',
          brandId: 'B01',
          name: 'RetentionPH',
          calendar: { days: [0, 1, 2, 3, 4, 5, 6], phOff: true },
          minStaff: 1,
          dayMin: {},
          dateMin: {},
          shift: 'Day',
        },
      ],
      employees: [
        {
          id: 'E01',
          name: 'Locked And Mixed',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [],
          allocations: ['P01'],
        },
        {
          id: 'E02',
          name: 'On Leave',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [],
          allocations: ['P02'],
        },
        {
          id: 'E03',
          name: 'PH Off Emp',
          podId: 'POD1',
          weeklyOffs: 1,
          preferredOffDays: [],
          allocations: ['P02'],
        },
      ],
      roster: {
        'E01|2027-01-12': 'W',
        'E02|2027-01-12': 'L',
        'E03|2027-01-12': 'WO',
      },
      locked: { 'E03|2027-01-12': true },
      leaves: [{ employeeId: 'E02', date: '2027-01-12', type: 'L' }],
      covers: [{ date: '2027-01-12', processId: 'P02', employeeId: 'E01', origin: 'auto' }],
    });

    const res = applyHolidayChange(base, null, { date: '2027-01-12', name: 'Special Close' });
    expect(res.next.roster['E01|2027-01-12']).toBe('W');
    expect(res.next.roster['E02|2027-01-12']).toBe('L');
    expect(res.next.roster['E03|2027-01-12']).toBe('WO');
    // E01 remained 'W' due to P01 (phOff: false), yet auto cover on closed P02 (phOff: true) must be pruned
    expect(res.next.covers).toEqual([]);
  });
});
