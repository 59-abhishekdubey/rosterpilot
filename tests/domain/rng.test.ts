import { describe, expect, it } from 'vitest';
import { monthSeed, mulberry32 } from '@/domain/rng';

describe('seeded RNG', () => {
  it('produces identical sequence for identical seeds and values in [0, 1)', () => {
    const a = mulberry32(11);
    const b = mulberry32(11);
    const seqA = Array.from({ length: 10 }, () => a());
    const seqB = Array.from({ length: 10 }, () => b());

    expect(seqA).toEqual(seqB);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('diverges for different seeds and derives stable monthSeed', () => {
    const a = mulberry32(11)();
    const b = mulberry32(12)();
    expect(a).not.toBe(b);
    expect(monthSeed('2027-01', 11)).toBe(monthSeed('2027-01', 11));
    expect(monthSeed('2027-01', 11)).not.toBe(monthSeed('2027-02', 11));
  });
});
