import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseAppState } from '@/domain/schema';
import { parseCellKey } from '@/domain/dates';

function readJson(relPath: string): unknown {
  return JSON.parse(readFileSync(join(process.cwd(), relPath), 'utf8'));
}

describe('sample and golden fixtures', () => {
  it('parses data/sample-2027-01.json and satisfies referential integrity', () => {
    const state = parseAppState(readJson('data/sample-2027-01.json'));

    expect(state.schemaVersion).toBe(1);
    expect(state.month).toBe('2027-01');
    expect(state.status).toBe('Draft');
    expect(state.pods).toHaveLength(4);
    expect(state.brands).toHaveLength(27);
    expect(state.processes).toHaveLength(52);
    expect(state.employees).toHaveLength(34);
    expect(state.holidays).toHaveLength(4);
    expect(state.leaves).toHaveLength(9);
    expect(state.covers).toEqual([]);
    expect(state.roster).toEqual({});
    expect(state.locked).toEqual({});
    expect(state.settings).toEqual({
      maxLoad: 4,
      maxConsecutive: 6,
      allowCrossPod: true,
    });

    const podIds = new Set(state.pods.map((p) => p.id));
    const brandIds = new Set(state.brands.map((b) => b.id));
    const procIds = new Set(state.processes.map((p) => p.id));
    const empIds = new Set(state.employees.map((e) => e.id));

    for (const b of state.brands) {
      expect(podIds.has(b.podId)).toBe(true);
    }
    for (const p of state.processes) {
      expect(brandIds.has(p.brandId)).toBe(true);
    }
    for (const e of state.employees) {
      expect(podIds.has(e.podId)).toBe(true);
      for (const pid of e.allocations) {
        expect(procIds.has(pid)).toBe(true);
      }
    }
    for (const l of state.leaves) {
      expect(empIds.has(l.employeeId)).toBe(true);
    }
  });

  it('parses data/golden-prototype-output-2027-01.json with 150 covers and 34x31 roster cells', () => {
    const golden = parseAppState(readJson('data/golden-prototype-output-2027-01.json'));

    expect(golden.covers).toHaveLength(150);
    expect(Object.keys(golden.roster)).toHaveLength(34 * 31);
    for (const key of Object.keys(golden.roster)) {
      const parsed = parseCellKey(key);
      expect(parsed.date.startsWith('2027-01-')).toBe(true);
    }
  });
});
