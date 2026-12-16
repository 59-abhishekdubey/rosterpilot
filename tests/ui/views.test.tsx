import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { rosterStore, type ViewId } from '@/ui/store';
import { StoreProvider } from '@/ui/StoreContext';
import { App } from '@/ui/App';
import { CellPopover } from '@/ui/components/CellPopover';

describe('UI views integration', () => {
  afterEach(() => {
    rosterStore.getState().resetSample();
    rosterStore.getState().setView('roster');
    rosterStore.getState().setScope('company', null);
  });

  it('renders every navigation view cleanly', () => {
    const expectations: [ViewId, string][] = [
      ['roster', 'Atlas pod'],
      ['coverage', 'Only processes with gaps'],
      ['issues', 'Auto-fill gaps with backups'],
      ['changes', 'Employee becomes unavailable'],
      ['employees', 'Add employee'],
      ['brands', 'single-resource'],
      ['pods', 'Open pod roster'],
      ['calendar', 'Public holidays'],
      ['settings', 'Monthly fairness summary'],
    ];

    for (const [view, needle] of expectations) {
      rosterStore.getState().setView(view);
      const html = renderToStaticMarkup(
        <StoreProvider>
          <App />
        </StoreProvider>,
      );
      expect(html).toContain(needle);
    }
  });

  it('displays impact diff and FixPanel options on Handle changes after E15 leave 2027-01-13', () => {
    rosterStore.getState().setView('changes');
    rosterStore
      .getState()
      .applyOp(
        { kind: 'AddLeave', employeeId: 'E15', date: '2027-01-13', type: 'L' },
        'Rahul Desai · Leave Wed 13 Jan',
      );
    const html = renderToStaticMarkup(
      <StoreProvider>
        <App />
      </StoreProvider>,
    );
    expect(html).toContain('Impact: Rahul Desai');
    expect(html).toContain('2 gaps introduced');
    expect(html).toContain('Urban Weave');
    expect(html).toContain('Auto-resolve all');
    expect(html).toContain('Undo change');
  });

  it('locks SetStatus buttons on approved leaves in CellPopover and renders accessible tabs/buttons', () => {
    rosterStore
      .getState()
      .applyOp({ kind: 'AddLeave', employeeId: 'E15', date: '2027-01-13', type: 'L' });

    const popHtml = renderToStaticMarkup(
      <StoreProvider>
        <CellPopover
          target={{ kind: 'emp', employeeId: 'E15', date: '2027-01-13', x: 100, y: 100 }}
          onClose={() => {}}
          onOpenFix={() => {}}
        />
      </StoreProvider>,
    );
    expect(popHtml).toContain('aria-label="Employee cell actions"');
    expect(popHtml).toContain('leave locked');
    expect(popHtml).toContain('disabled=""');
    expect(popHtml).toContain('Remove leave');

    const rosterHtml = renderToStaticMarkup(
      <StoreProvider>
        <App />
      </StoreProvider>,
    );
    expect(rosterHtml).toContain('<button type="button" class="nm">');
    expect(rosterHtml).toContain('role="tab" aria-selected="true"');
  });
});
