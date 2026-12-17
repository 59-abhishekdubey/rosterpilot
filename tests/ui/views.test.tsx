import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { rosterStore, type ViewId } from '@/ui/store';
import { StoreProvider } from '@/ui/StoreContext';
import { App } from '@/ui/App';
import { HolidayFormModal, LeaveFormModal } from '@/ui/components/CalendarModals';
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
    expect(rosterHtml).toContain('class="nm" aria-label="Aditya Patil, pod lead"');
    expect(rosterHtml).toContain('role="tab" aria-selected="true"');
  });

  it('T8: shows gaps on both brands in Handle changes impact view when multi-brand E33 takes leave before backups', () => {
    const app = rosterStore.getState().app;
    const workDay = Object.keys(app.roster)
      .filter((k) => k.startsWith('E33|') && app.roster[k] === 'W')
      .map((k) => k.split('|')[1]!)
      .find((d) => !app.holidays.some((h) => h.date === d))!;

    rosterStore.getState().setView('changes');
    rosterStore
      .getState()
      .applyOps(
        [{ kind: 'AddLeave', employeeId: 'E33', date: workDay, type: 'L' }],
        `Siddharth Rane · Leave ${workDay}`,
      );

    const html = renderToStaticMarkup(
      <StoreProvider>
        <App />
      </StoreProvider>,
    );
    expect(html).toContain('<b>Ayura Herbals · NDR</b>');
    expect(html).toContain('<b>Stride Active · ACC</b>');
    expect(html).toContain('2 gaps introduced');
  });

  it('CRUD-1: CalendarView renders Edit buttons and applies holiday/leave edits via engine change handler with Undo', () => {
    rosterStore.getState().setView('calendar');
    const initialHtml = renderToStaticMarkup(
      <StoreProvider>
        <App />
      </StoreProvider>,
    );
    expect(initialHtml).toContain('Edit Republic Day');
    expect(initialHtml).toContain('Edit leave E14 2027-01-11');
    expect(initialHtml).toContain('aria-label="Add public holiday"');
    expect(initialHtml).toContain('aria-label="Add leave or comp-off"');

    // Prefilled modal forms render the existing values on Edit
    const holModalHtml = renderToStaticMarkup(
      <HolidayFormModal
        target={{ date: '2027-01-26', name: 'Republic Day' }}
        defaultMonth="2027-01"
        onClose={() => {}}
        onSave={() => {}}
        onError={() => {}}
      />,
    );
    expect(holModalHtml).toContain('Edit public holiday');
    expect(holModalHtml).toContain('value="2027-01-26"');
    expect(holModalHtml).toContain('value="Republic Day"');

    const leaveModalHtml = renderToStaticMarkup(
      <LeaveFormModal
        target={{ employeeId: 'E14', date: '2027-01-11', type: 'L' }}
        defaultMonth="2027-01"
        employees={rosterStore.getState().app.employees}
        onClose={() => {}}
        onAdd={() => {}}
        onEdit={() => {}}
        onError={() => {}}
      />,
    );
    expect(leaveModalHtml).toContain('Edit leave / comp-off');
    expect(leaveModalHtml).toContain('value="2027-01-11"');
    expect(leaveModalHtml).toContain('value="E14" selected');

    // Same-employee / same-date L -> CO toggle updates type cleanly without duplicates
    rosterStore.getState().editLeave('E14', '2027-01-11', 'E14', '2027-01-11', 'CO');
    expect(
      rosterStore
        .getState()
        .app.leaves.filter((l) => l.employeeId === 'E14' && l.date === '2027-01-11'),
    ).toEqual([{ employeeId: 'E14', date: '2027-01-11', type: 'CO' }]);

    // Moving a leave onto another date computes batch impact once without phantom resolved issues
    rosterStore.getState().editLeave('E14', '2027-01-11', 'E14', '2027-01-12', 'L');
    expect(rosterStore.getState().impact?.resolved).toEqual([]);

    // Moving a leave to E15 on 2027-01-13 triggers E15 Urban Weave gaps in impact summary & Undo restores clean state
    rosterStore.getState().editLeave('E14', '2027-01-12', 'E15', '2027-01-13', 'CO');
    const afterLeaveHtml = renderToStaticMarkup(
      <StoreProvider>
        <App />
      </StoreProvider>,
    );
    expect(afterLeaveHtml).toContain('Urban Weave');
    expect(afterLeaveHtml).toContain('2 gaps introduced');
    expect(rosterStore.getState().canUndo).toBe(true);

    rosterStore.getState().undo();
    expect(rosterStore.getState().issues.filter((i) => i.severity === 'mandatory')).toHaveLength(0);

    // Editing a holiday updates holiday date cleanly via engine handler with Undo
    rosterStore.getState().editHoliday('2027-01-26', '2027-01-20', 'Special Holiday');
    expect(rosterStore.getState().app.holidays.some((h) => h.date === '2027-01-20')).toBe(true);
    expect(rosterStore.getState().canUndo).toBe(true);
    rosterStore.getState().undo();
    expect(rosterStore.getState().app.holidays.some((h) => h.date === '2027-01-26')).toBe(true);
  });
});
