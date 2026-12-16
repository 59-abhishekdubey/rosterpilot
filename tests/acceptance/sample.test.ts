import { describe, expect, it } from 'vitest';
import { parseAppState } from '@/domain';
import { generate, optimise, validate } from '@/engine';
import sampleJson from '../../data/sample-2027-01.json';

describe('Acceptance: sample-2027-01.json', () => {
  it('generates data/sample-2027-01.json with 0 mandatory issues in under 1 second', () => {
    const parsed = parseAppState(sampleJson);
    const t0 = performance.now();
    const generated = generate(parsed, 11);
    const elapsedMs = performance.now() - t0;

    const issues = validate(generated);
    const mandatoryIssues = issues.filter((i) => i.severity === 'mandatory');

    expect(mandatoryIssues).toHaveLength(0);
    expect(elapsedMs).toBeLessThan(1000);

    const optimised = optimise(generated, 11);
    const optimisedMandatory = validate(optimised).filter((i) => i.severity === 'mandatory');
    expect(optimisedMandatory).toHaveLength(0);
  });
});
