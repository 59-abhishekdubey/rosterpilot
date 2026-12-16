import { describe, expect, it } from 'vitest';
import { cellKey, daysOf } from '@/domain';
import type { AppState, Brand, Employee, Pod, Process } from '@/domain';
import { generate, validate } from '@/engine';

function buildScale120State(): AppState {
  const pods: Pod[] = [];
  const brands: Brand[] = [];
  const processes: Process[] = [];
  const employees: Employee[] = [];

  for (let p = 1; p <= 12; p++) {
    const podId = `POD${String(p).padStart(2, '0')}`;
    const firstEmp = `E${String((p - 1) * 10 + 1).padStart(3, '0')}`;
    pods.push({ id: podId, name: `Pod ${p}`, leadId: firstEmp });

    for (let b = 1; b <= 5; b++) {
      const brandIdx = (p - 1) * 5 + b;
      const brandId = `B${String(brandIdx).padStart(3, '0')}`;
      brands.push({ id: brandId, name: `Brand ${brandIdx}`, podId });

      const procId = `P${String(brandIdx).padStart(3, '0')}`;
      processes.push({
        id: procId,
        brandId,
        name: 'CS',
        calendar: { days: [1, 2, 3, 4, 5, 6], phOff: true },
        minStaff: 1,
        dayMin: {},
        dateMin: {},
        shift: 'Day',
      });
    }

    for (let e = 1; e <= 10; e++) {
      const empIdx = (p - 1) * 10 + e;
      const empId = `E${String(empIdx).padStart(3, '0')}`;
      const brandOffset = ((e - 1) % 5) + 1;
      const procId = `P${String((p - 1) * 5 + brandOffset).padStart(3, '0')}`;
      employees.push({
        id: empId,
        name: `Employee ${empIdx}`,
        podId,
        weeklyOffs: 1,
        preferredOffDays: [0],
        allocations: [procId],
      });
    }
  }

  return {
    schemaVersion: 1,
    month: '2027-01',
    pods,
    brands,
    processes,
    employees,
    holidays: [{ date: '2027-01-26', name: 'Republic Day' }],
    leaves: [],
    roster: {},
    locked: {},
    covers: [],
    settings: { maxLoad: 2, maxConsecutive: 6, allowCrossPod: false },
    status: 'Draft',
  };
}

describe('Scale benchmark: 120 employees', () => {
  it('generates a 120-employee month in under 2 seconds with 0 mandatory issues', () => {
    const state = buildScale120State();
    const days = daysOf(state.month);

    const t0 = performance.now();
    const generated = generate(state, 11);
    const elapsedMs = performance.now() - t0;

    expect(generated.employees).toHaveLength(120);
    for (const emp of generated.employees) {
      expect(generated.roster[cellKey(emp.id, days[0]!)]).toBeDefined();
    }
    const mandatory = validate(generated).filter((i) => i.severity === 'mandatory');
    expect(mandatory).toHaveLength(0);
    expect(elapsedMs).toBeLessThan(2000);
  });
});
