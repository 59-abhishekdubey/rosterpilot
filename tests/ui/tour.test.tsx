import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App } from '@/ui/App';
import { StoreProvider } from '@/ui/StoreContext';
import { Tour } from '@/ui/components/Tour';
import {
  computeTourAnchor,
  markTourSeen,
  readTourSeen,
  TOUR_SEEN_KEY,
  TOUR_STEPS,
} from '@/ui/components/tourSteps';

describe('First-time guided tour', () => {
  it('defines the 6 required tour steps and storage key', () => {
    expect(TOUR_SEEN_KEY).toBe('rosterpilot-tour-seen-v1');
    expect(TOUR_STEPS).toHaveLength(6);
    const joined = TOUR_STEPS.map((s) => `${s.title} ${s.body}`).join(' ');
    expect(joined).toMatch(/status codes/i);
    expect(joined).toMatch(/Coverage/i);
    expect(joined).toMatch(/Undo/i);
    expect(joined).toMatch(/mandatory/i);
    expect(joined).toMatch(/backup/i);
    expect(joined).toMatch(/export/i);
  });

  it('reads and writes localStorage safely inside try/catch', () => {
    const bag = new Map<string, string>();
    const okStore = {
      getItem: (k: string) => bag.get(k) ?? null,
      setItem: (k: string, v: string) => {
        bag.set(k, v);
      },
    };
    expect(readTourSeen(okStore)).toBe(false);
    expect(markTourSeen(okStore)).toBe(true);
    expect(bag.get(TOUR_SEEN_KEY)).toBe('1');
    expect(readTourSeen(okStore)).toBe(true);

    const throwingStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(readTourSeen(throwingStore)).toBe(false);
    expect(markTourSeen(throwingStore)).toBe(false);
  });

  it('renders compact welcome card with Start tour and Skip inside an accessible dialog', () => {
    const html = renderToStaticMarkup(
      <Tour
        mode="welcome"
        stepIndex={0}
        onStart={() => {}}
        onStepChange={() => {}}
        onClose={() => {}}
      />,
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('Start tour');
    expect(html).toContain('Skip');
  });

  it('renders step progress ("n / 6") and Next/Back/Skip/Done controls across steps', () => {
    const firstHtml = renderToStaticMarkup(
      <Tour
        mode="step"
        stepIndex={0}
        onStart={() => {}}
        onStepChange={() => {}}
        onClose={() => {}}
      />,
    );
    expect(firstHtml).toContain('1 / 6');
    expect(firstHtml).toContain('Next');
    expect(firstHtml).toContain('Skip');
    expect(firstHtml).not.toContain('Done');

    const midHtml = renderToStaticMarkup(
      <Tour
        mode="step"
        stepIndex={2}
        onStart={() => {}}
        onStepChange={() => {}}
        onClose={() => {}}
      />,
    );
    expect(midHtml).toContain('3 / 6');
    expect(midHtml).toContain('Back');
    expect(midHtml).toContain('Next');

    const lastHtml = renderToStaticMarkup(
      <Tour
        mode="step"
        stepIndex={5}
        onStart={() => {}}
        onStepChange={() => {}}
        onClose={() => {}}
      />,
    );
    expect(lastHtml).toContain('6 / 6');
    expect(lastHtml).toContain('Back');
    expect(lastHtml).toContain('Done');
  });

  it('falls back to centred placement when anchor target is missing, off-screen, or viewport is 375px', () => {
    expect(computeTourAnchor(null, { width: 1280, height: 800 }).centered).toBe(true);
    expect(
      computeTourAnchor(
        { left: -40, top: 10, right: 20, bottom: 40, width: 60, height: 30 },
        { width: 1280, height: 800 },
      ).centered,
    ).toBe(true);
    expect(
      computeTourAnchor(
        { left: 20, top: 80, right: 200, bottom: 120, width: 180, height: 40 },
        { width: 375, height: 812 },
      ).centered,
    ).toBe(true);

    const desktopAnchored = computeTourAnchor(
      { left: 16, top: 200, right: 200, bottom: 232, width: 184, height: 32 },
      { width: 1280, height: 800 },
    );
    expect(desktopAnchored.centered).toBe(false);
    expect(desktopAnchored.left).toBeGreaterThanOrEqual(12);
    expect(desktopAnchored.top).toBeGreaterThanOrEqual(12);
  });

  it('wires Take tour button and data-tour targets in App without Unicode UI glyphs, and respects reduced motion', () => {
    const html = renderToStaticMarkup(
      <StoreProvider>
        <App />
      </StoreProvider>,
    );
    expect(html).toContain('Take tour');
    expect(html).toContain('aria-label="Take tour"');
    expect(html).toContain('data-tour="views"');
    expect(html).toContain('data-tour="roster-grid"');
    expect(html).toContain('data-tour="issues"');
    expect(html).toContain('data-tour="changes"');
    expect(html).toContain('data-tour="exports"');
    expect(/[✕★●✓]/.test(html)).toBe(false);

    const stepHtml = renderToStaticMarkup(
      <Tour
        mode="step"
        stepIndex={0}
        onStart={() => {}}
        onStepChange={() => {}}
        onClose={() => {}}
      />,
    );
    expect(/[✕★●✓]/.test(stepHtml)).toBe(false);

    const css = readFileSync(join(process.cwd(), 'src/ui/styles.css'), 'utf8');
    expect(css).toContain('prefers-reduced-motion');
  });
});
