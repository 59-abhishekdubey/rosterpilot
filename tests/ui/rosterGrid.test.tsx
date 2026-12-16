import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { rosterStore } from '@/ui/store';
import { RosterView } from '@/ui/views/RosterView';
import { StoreProvider } from '@/ui/StoreContext';

describe('RosterView and 35x31 grid performance', () => {
  afterEach(() => {
    rosterStore.getState().resetSample();
    rosterStore.getState().setScope('company', null);
  });

  it('renders all 5 roster scopes cleanly without scheduling logic in components', () => {
    rosterStore.getState().setScope('company', null);
    const companyHtml = renderToStaticMarkup(
      <StoreProvider>
        <RosterView />
      </StoreProvider>,
    );
    expect(companyHtml).toContain('Coverage gaps');
    expect(companyHtml).toContain('Working');
    expect(companyHtml).toContain('Atlas pod');

    rosterStore.getState().setScope('pod', 'POD1');
    const podHtml = renderToStaticMarkup(
      <StoreProvider>
        <RosterView />
      </StoreProvider>,
    );
    expect(podHtml).toContain('Lumen Skincare · CS');

    rosterStore.getState().setScope('brand', 'B01');
    const brandHtml = renderToStaticMarkup(
      <StoreProvider>
        <RosterView />
      </StoreProvider>,
    );
    expect(brandHtml).toContain('Lumen Skincare · ACC');

    rosterStore.getState().setScope('process', 'P01');
    const procHtml = renderToStaticMarkup(
      <StoreProvider>
        <RosterView />
      </StoreProvider>,
    );
    expect(procHtml).toContain('Aarav Mehta');

    rosterStore.getState().setScope('employee', 'E01');
    const empHtml = renderToStaticMarkup(
      <StoreProvider>
        <RosterView />
      </StoreProvider>,
    );
    expect(empHtml).toContain('PH worked (comp-off credit)');
  });

  it('renders a 35x31 employee roster grid in under 100ms', () => {
    rosterStore.getState().saveEmployee(null, {
      name: 'Employee 35',
      podId: 'POD1',
      weeklyOffs: 1,
      preferredOffDays: [],
      allocations: ['P01'],
    });
    rosterStore.getState().generateRoster(false);
    rosterStore.getState().setScope('company', null);

    // Warm up once after generateRoster setup, then take the median of 3 renders
    // so parallel test-runner GC pauses do not skew the render budget check.
    const warmupHtml = renderToStaticMarkup(
      <StoreProvider>
        <RosterView />
      </StoreProvider>,
    );
    const samples: number[] = [];
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      renderToStaticMarkup(
        <StoreProvider>
          <RosterView />
        </StoreProvider>,
      );
      samples.push(performance.now() - t0);
    }
    samples.sort((a, b) => a - b);
    const medianMs = samples[1]!;

    expect(rosterStore.getState().app.employees).toHaveLength(35);
    expect(warmupHtml).toContain('Employee 35');
    expect(medianMs).toBeLessThan(100);
  });
});
