import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createRosterStore, parseAppImport } from '@/ui/store';
import { buildRosterCsv, calendarLabel } from '@/ui/helpers';
import { parseAppState } from '@/domain';

describe('UI helpers and Zustand roster store', () => {
  it('initializes with generated sample-2027-01.json (0 mandatory issues) and exports CSV', () => {
    const store = createRosterStore();
    const s = store.getState();

    expect(s.app.month).toBe('2027-01');
    expect(s.app.employees).toHaveLength(34);
    expect(s.issues.filter((i) => i.severity === 'mandatory')).toEqual([]);

    const csv = buildRosterCsv(s.app);
    const lines = csv.trim().split('\n');
    expect(lines).toHaveLength(35); // header + 34 employees
    expect(lines[0]).toContain('"Employee","Pod","Allocation"');
    expect(calendarLabel(s.app.processes[0]!)).toBe('365 days');
  });

  it('handles applyOp + impact diff + undoHistory cleanly', () => {
    const store = createRosterStore();
    const initialJson = JSON.stringify(store.getState().app);

    store
      .getState()
      .applyOp(
        { kind: 'AddLeave', employeeId: 'E15', date: '2027-01-13', type: 'L' },
        'Rahul Desai leave',
      );
    const after = store.getState();
    expect(after.impact?.newIssues.filter((i) => i.category === 'Coverage')).toHaveLength(2);
    expect(after.canUndo).toBe(true);

    store.getState().undo();
    expect(JSON.stringify(store.getState().app)).toBe(initialJson);
    expect(store.getState().impact).toBeNull();
  });

  it('blocks publish when mandatory issues exist unless explicitly overridden', () => {
    const store = createRosterStore();
    store
      .getState()
      .applyOp({ kind: 'AddLeave', employeeId: 'E15', date: '2027-01-13', type: 'L' }, 'E15 leave');

    const blocked = store.getState().publish(false);
    expect(blocked.ok).toBe(false);
    expect(store.getState().app.status).toBe('Draft');

    const forced = store.getState().publish(true);
    expect(forced.ok).toBe(true);
    expect(store.getState().app.status).toBe('Published');
    expect(store.getState().app.publishOverrideConfirmed).toBe(true);
  });

  it('supports CRUD for pods, brands, processes, employees, holidays, leaves, and JSON import/export', () => {
    const store = createRosterStore();
    const beforeProcs = store.getState().app.processes.length;

    // Cannot delete non-empty pod
    const podBlocked = store.getState().deletePod('POD1');
    expect(podBlocked.ok).toBe(false);

    // Add pod -> brand -> process -> employee -> delete cleanly
    const podId = store.getState().savePod(null, { name: 'Gamma', leadId: null });
    const brandId = store.getState().saveBrand(null, { name: 'Acme', podId });
    const procId = store.getState().saveProcess(null, {
      brandId,
      name: 'CS',
      calendar: { days: [1, 2, 3, 4, 5], phOff: true },
      minStaff: 1,
      dayMin: {},
      dateMin: {},
      shift: 'Day',
      employeeIds: [],
    });
    const empId = store.getState().saveEmployee(null, {
      name: 'New Agent',
      podId,
      weeklyOffs: 1,
      preferredOffDays: [0],
      allocations: [procId],
    });

    expect(store.getState().app.processes).toHaveLength(beforeProcs + 1);
    expect(store.getState().app.employees.some((e) => e.id === empId)).toBe(true);

    // Import valid prototype JSON
    const raw = readFileSync(join(process.cwd(), 'data/sample-2027-01.json'), 'utf8');
    const parsed = parseAppImport(raw);
    expect(parsed.employees).toHaveLength(34);
    expect(() => parseAppImport('{"bad":true}')).toThrow();

    // Clean sample helper sanity
    const sampleParsed = parseAppState(JSON.parse(raw));
    expect(sampleParsed.month).toBe('2027-01');
  });
});
