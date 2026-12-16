import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { create } from 'zustand';
import { APP_TITLE } from '@/ui/App';

describe('scaffold smoke test', () => {
  it('resolves @/ alias and exposes APP_TITLE', () => {
    expect(APP_TITLE).toBe('RosterPilot');
  });

  it('wires zod and zustand cleanly', () => {
    const schema = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) });
    const parsed = schema.parse({ month: '2027-01' });

    const useSmokeStore = create<{ count: number; inc: () => void }>((set) => ({
      count: 0,
      inc: () => set((s) => ({ count: s.count + 1 })),
    }));

    expect(parsed.month).toBe('2027-01');
    expect(useSmokeStore.getState().count).toBe(0);
    useSmokeStore.getState().inc();
    expect(useSmokeStore.getState().count).toBe(1);
  });
});
