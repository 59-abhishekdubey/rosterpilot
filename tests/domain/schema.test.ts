import { describe, expect, it } from 'vitest';
import { parseAppState } from '@/domain/schema';

describe('AppState Zod schema', () => {
  it('parses canonical AppState cleanly', () => {
    const canonical = {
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
          dayMin: { '0': 1 },
          dateMin: { '2027-01-14': 2 },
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
      ],
      holidays: [{ date: '2027-01-01', name: 'New Year' }],
      leaves: [{ employeeId: 'E01', date: '2027-01-10', type: 'L' }],
      roster: { 'E01|2027-01-01': 'W' },
      locked: { 'E01|2027-01-01': true },
      covers: [{ employeeId: 'E01', date: '2027-01-02', processId: 'P01', origin: 'auto' }],
      settings: { maxLoad: 4, maxConsecutive: 6, allowCrossPod: true },
      status: 'Draft',
    };

    const parsed = parseAppState(canonical);
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.pods[0]?.leadId).toBe('E01');
    expect(parsed.brands[0]?.podId).toBe('POD1');
    expect(parsed.processes[0]?.calendar.phOff).toBe(false);
    expect(parsed.employees[0]?.allocations).toEqual(['P01']);
    expect(parsed.settings.allowCrossPod).toBe(true);
  });

  it('normalizes prototype JSON aliases into canonical AppState', () => {
    const prototypeShape = {
      month: '2027-01',
      pods: [{ id: 'POD1', name: 'Atlas', lead: 'E01' }],
      brands: [{ id: 'B01', name: 'Lumen', pod: 'POD1' }],
      processes: [
        {
          id: 'P01',
          brandId: 'B01',
          name: 'CS',
          cal: { days: [1, 2, 3, 4, 5], phOff: true },
          minStaff: 1,
          dayMin: {},
          dateMin: {},
          shift: 'Evening',
        },
      ],
      employees: [
        {
          id: 'E01',
          name: 'Aarav',
          pod: 'POD1',
          weeklyOffs: 1,
          prefOff: [6],
          assign: ['P01'],
        },
      ],
      holidays: [],
      leaves: [{ e: 'E01', d: '2027-01-08', type: 'CO' }],
      roster: {},
      locked: {},
      covers: [{ e: 'E01', d: '2027-01-09', p: 'P01', auto: false }],
      settings: { maxLoad: 4, maxConsecutive: 6, crossPod: false },
      status: 'Draft',
      dirty: false,
    };

    const parsed = parseAppState(prototypeShape);
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.pods[0]?.leadId).toBe('E01');
    expect(parsed.brands[0]?.podId).toBe('POD1');
    expect(parsed.processes[0]?.calendar).toEqual({ days: [1, 2, 3, 4, 5], phOff: true });
    expect(parsed.employees[0]).toEqual({
      id: 'E01',
      name: 'Aarav',
      podId: 'POD1',
      weeklyOffs: 1,
      preferredOffDays: [6],
      allocations: ['P01'],
    });
    expect(parsed.leaves[0]).toEqual({ employeeId: 'E01', date: '2027-01-08', type: 'CO' });
    expect(parsed.covers[0]).toEqual({
      employeeId: 'E01',
      date: '2027-01-09',
      processId: 'P01',
      origin: 'manual',
    });
    expect(parsed.settings.allowCrossPod).toBe(false);
  });

  it('rejects invalid month, shift, weeklyOffs, date, roster key, or status', () => {
    const base = {
      month: '2027-01',
      pods: [],
      brands: [],
      processes: [],
      employees: [],
      holidays: [],
      leaves: [],
      roster: {},
      locked: {},
      covers: [],
      settings: { maxLoad: 4, maxConsecutive: 6, allowCrossPod: true },
      status: 'Draft',
    };
    expect(() => parseAppState({ ...base, month: '2027-13' })).toThrow();
    expect(() => parseAppState({ ...base, roster: { 'E01|2027-01-01': 'X' } })).toThrow();
    expect(() => parseAppState({ ...base, roster: { E01: 'W' } })).toThrow();
    expect(() =>
      parseAppState({ ...base, holidays: [{ date: '2027-02-30', name: 'Bad' }] }),
    ).toThrow();
    expect(() =>
      parseAppState({
        ...base,
        processes: [
          {
            id: 'P01',
            brandId: 'B01',
            name: 'CS',
            calendar: { days: [1], phOff: true },
            minStaff: 1,
            shift: 'Midnight',
          },
        ],
      }),
    ).toThrow();
    expect(() =>
      parseAppState({
        ...base,
        employees: [
          {
            id: 'E01',
            name: 'Aarav',
            podId: 'POD1',
            weeklyOffs: 4,
            preferredOffDays: [],
            allocations: [],
          },
        ],
      }),
    ).toThrow();
  });
});
