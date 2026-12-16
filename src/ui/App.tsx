import { useEffect, useState, type ReactNode } from 'react';
import type { Issue } from '@/domain';
import { isAiEnabled } from '@/ai';
import { buildRosterCsv } from './helpers';
import type { ViewId } from './store';
import { useRoster } from './StoreContext';
import { AiChangeCard, AiIssueExplain } from './components/AiAssistPanel';
import { Modal } from './components/Modal';
import { BrandsView } from './views/BrandsView';
import { CalendarView } from './views/CalendarView';
import { ChangesView } from './views/ChangesView';
import { CoverageView } from './views/CoverageView';
import { EmployeesView } from './views/EmployeesView';
import { IssuesView } from './views/IssuesView';
import { PodsView } from './views/PodsView';
import { RosterView } from './views/RosterView';
import { SettingsView } from './views/SettingsView';

export const APP_TITLE = 'RosterPilot';

const NAV_ITEMS: ({ id: ViewId; label: string } | null)[] = [
  { id: 'roster', label: 'Roster' },
  { id: 'coverage', label: 'Coverage' },
  { id: 'issues', label: 'Issues' },
  { id: 'changes', label: 'Handle changes' },
  null,
  { id: 'employees', label: 'Employees' },
  { id: 'brands', label: 'Brands & processes' },
  { id: 'pods', label: 'Pods' },
  { id: 'calendar', label: 'Holidays & leaves' },
  { id: 'settings', label: 'Settings & logic' },
];

const TITLES: Record<ViewId, string> = {
  roster: 'Roster',
  coverage: 'Coverage matrix',
  issues: 'Validation',
  changes: 'Handle changes',
  employees: 'Employees',
  brands: 'Brands & processes',
  pods: 'Pods',
  calendar: 'Holidays & leaves',
  settings: 'Settings & logic',
};

interface AppProps {
  aiEnabled?: boolean;
  changesAiSlot?: ReactNode;
  renderIssueExtra?: (issue: Issue) => ReactNode;
}

export function App({ aiEnabled, changesAiSlot, renderIssueExtra }: AppProps = {}) {
  const useAi = aiEnabled ?? isAiEnabled();
  const effectiveChangesAiSlot = changesAiSlot ?? (useAi ? <AiChangeCard /> : undefined);
  const effectiveRenderIssueExtra =
    renderIssueExtra ??
    (useAi
      ? (issue: Issue) => <AiIssueExplain key={`${issue.id}:${issue.detail}`} issue={issue} />
      : undefined);
  const app = useRoster((s) => s.app);
  const issues = useRoster((s) => s.issues);
  const view = useRoster((s) => s.view);
  const canUndo = useRoster((s) => s.canUndo);
  const darkMode = useRoster((s) => s.darkMode);
  const toastMessage = useRoster((s) => s.toastMessage);
  const setView = useRoster((s) => s.setView);
  const setMonth = useRoster((s) => s.setMonth);
  const toggleDarkMode = useRoster((s) => s.toggleDarkMode);
  const generateRoster = useRoster((s) => s.generateRoster);
  const optimiseRoster = useRoster((s) => s.optimiseRoster);
  const undo = useRoster((s) => s.undo);
  const publish = useRoster((s) => s.publish);
  const showToast = useRoster((s) => s.showToast);
  const hydrateIndexedDb = useRoster((s) => s.hydrateIndexedDb);

  const [overrideConfirmCount, setOverrideConfirmCount] = useState<number | null>(null);

  useEffect(() => {
    void hydrateIndexedDb();
  }, [hydrateIndexedDb]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', darkMode);
    }
  }, [darkMode]);

  useEffect(() => {
    if (!toastMessage) return;
    const id = window.setTimeout(() => showToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toastMessage, showToast]);

  const mandatoryCount = issues.filter((i) => i.severity === 'mandatory').length;
  const ruleCount = issues.filter((i) => i.severity === 'rule').length;

  const downloadCsv = () => {
    const csv = buildRosterCsv(app);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `roster-${app.month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <aside aria-label="Primary navigation">
        <div className="logo">
          <b>R</b>
          <span>{APP_TITLE}</span>
        </div>
        {NAV_ITEMS.map((item, idx) =>
          item === null ? (
            <div key={`sep-${idx}`} className="sep">
              Configure
            </div>
          ) : (
            <button
              key={item.id}
              type="button"
              aria-current={view === item.id ? 'page' : undefined}
              className={`nav${view === item.id ? ' on' : ''}`}
              onClick={() => setView(item.id)}
            >
              {item.label}
              {item.id === 'issues' && mandatoryCount > 0 && (
                <span className="n">{mandatoryCount}</span>
              )}
            </button>
          ),
        )}
        <div className="foot">
          <button type="button" className="btn sm" onClick={toggleDarkMode}>
            {darkMode ? 'Light mode' : 'Dark mode'}
          </button>
        </div>
      </aside>

      <main id="main-content" tabIndex={-1}>
        <header className="top">
          <h1>{TITLES[view]}</h1>
          <input
            type="month"
            aria-label="Roster month"
            value={app.month}
            onChange={(ev) => {
              if (ev.target.value) setMonth(ev.target.value);
            }}
          />
          <span className={`pill${app.status === 'Published' ? ' ok' : ''}`}>
            <i />
            {app.status}
            {app.status === 'Published' && app.publishOverrideConfirmed ? ' (Override)' : ''}
          </span>
          <button
            type="button"
            className={`pill ${mandatoryCount > 0 ? 'er' : 'ok'}`}
            style={{ cursor: 'pointer' }}
            onClick={() => setView('issues')}
          >
            <i />
            {mandatoryCount} mandatory · {ruleCount} rules
          </button>
          <span className="sp" />
          {canUndo && (
            <button type="button" className="btn" onClick={undo}>
              Undo
            </button>
          )}
          <button type="button" className="btn" onClick={downloadCsv}>
            Export CSV
          </button>
          <button type="button" className="btn" onClick={() => window.print()}>
            Print / PDF
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              const res = publish(false);
              if (!res.ok) {
                setOverrideConfirmCount(res.mandatoryCount);
              }
            }}
          >
            Publish
          </button>
          <button type="button" className="btn" onClick={optimiseRoster}>
            Optimise
          </button>
          <button type="button" className="btn pri" onClick={() => generateRoster(true)}>
            Generate roster
          </button>
        </header>

        {view === 'roster' && <RosterView />}
        {view === 'coverage' && <CoverageView />}
        {view === 'issues' && <IssuesView renderIssueExtra={effectiveRenderIssueExtra} />}
        {view === 'changes' && <ChangesView aiSlot={effectiveChangesAiSlot} />}
        {view === 'employees' && <EmployeesView />}
        {view === 'brands' && <BrandsView />}
        {view === 'pods' && <PodsView />}
        {view === 'calendar' && <CalendarView />}
        {view === 'settings' && <SettingsView />}
      </main>

      {overrideConfirmCount !== null && (
        <Modal
          title="Confirm publish override"
          onClose={() => setOverrideConfirmCount(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setOverrideConfirmCount(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn pri"
                onClick={() => {
                  publish(true);
                  setOverrideConfirmCount(null);
                }}
              >
                Publish with override
              </button>
            </>
          }
        >
          <b>{overrideConfirmCount}</b> mandatory issue
          {overrideConfirmCount === 1 ? ' is' : 's are'} unresolved. Publishing now will flag this
          roster as an Operations Manager override.
        </Modal>
      )}

      {toastMessage && (
        <div className="toast" role="status" aria-live="polite">
          {toastMessage}
        </div>
      )}
    </div>
  );
}
