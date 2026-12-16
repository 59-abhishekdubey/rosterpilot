import { describe, expect, it } from 'vitest';
import { cellKey, parseAppState } from '@/domain';
import { applyChange, createHistory, generate, pushHistory, undoHistory } from '@/engine';
import sampleJson from '../../data/sample-2027-01.json';

describe('Acceptance: change-e15 (2027-01-13)', () => {
  it('creates exactly 2 gaps (Urban Weave CS + NDR) with same-pod backup suggestions and clean undo', () => {
    const initial = generate(parseAppState(sampleJson), 11);
    let history = createHistory(initial);

    const res = applyChange(initial, {
      kind: 'AddLeave',
      employeeId: 'E15',
      date: '2027-01-13',
      type: 'L',
    });
    history = pushHistory(history, res.next);

    expect(res.next.roster[cellKey('E15', '2027-01-13')]).toBe('L');

    const newGaps = res.newIssues.filter((i) => i.category === 'Coverage');
    expect(newGaps).toHaveLength(2);

    const brandMap = new Map(initial.brands.map((b) => [b.id, b]));
    const procMap = new Map(initial.processes.map((p) => [p.id, p]));
    const empMap = new Map(initial.employees.map((e) => [e.id, e]));
    const e15 = empMap.get('E15')!;

    const names = newGaps.map((g) => {
      const p = procMap.get(g.processId ?? '');
      const b = p ? brandMap.get(p.brandId) : undefined;
      return `${b?.name ?? ''} ${p?.name ?? ''}`;
    });
    expect(names.sort()).toEqual(['Urban Weave CS', 'Urban Weave NDR']);

    for (const gap of newGaps) {
      const backups = (gap.suggestions ?? []).filter((s) => s.kind === 'cover');
      expect(backups.length).toBeGreaterThanOrEqual(1);
      expect(
        backups.some((s) => s.kind === 'cover' && empMap.get(s.employeeId)?.podId === e15.podId),
      ).toBe(true);
    }

    const undone = undoHistory(history);
    expect(JSON.stringify(undone.present)).toBe(JSON.stringify(initial));
  });
});
