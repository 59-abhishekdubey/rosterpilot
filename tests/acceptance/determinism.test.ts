import { describe, expect, it } from 'vitest';
import { cellKey, parseAppState } from '@/domain';
import { generate, optimise } from '@/engine';
import sampleJson from '../../data/sample-2027-01.json';

describe('Acceptance: determinism and lock/leave preservation', () => {
  it('produces identical output for the same seed twice', () => {
    const input = parseAppState(sampleJson);
    const runA = optimise(generate(input, 11), 11);
    const runB = optimise(generate(input, 11), 11);

    expect(JSON.stringify(runA)).toBe(JSON.stringify(runB));
  }, 15_000);

  it('preserves locked manual cells and approved leaves across generation', () => {
    const input = parseAppState(sampleJson);
    const lockedKey = cellKey('E01', '2027-01-11');
    const leaveKey = cellKey('E03', '2027-01-12');

    const modified = {
      ...input,
      roster: {
        ...input.roster,
        [lockedKey]: 'WO' as const,
        [leaveKey]: 'L' as const,
      },
      locked: {
        ...input.locked,
        [lockedKey]: true as const,
      },
      leaves: [...input.leaves, { employeeId: 'E03', date: '2027-01-12', type: 'L' as const }],
    };

    const generated = generate(modified, 11);
    expect(generated.roster[lockedKey]).toBe('WO');
    expect(generated.locked[lockedKey]).toBe(true);
    expect(generated.roster[leaveKey]).toBe('L');

    const optimised = optimise(generated, 11);
    expect(optimised.roster[lockedKey]).toBe('WO');
    expect(optimised.locked[lockedKey]).toBe(true);
    expect(optimised.roster[leaveKey]).toBe('L');
  });
});
