import { useEffect, useState, type ReactNode } from 'react';
import type { Issue } from '@/domain';
import { isAiEnabled } from '@/ai';
import { buildRosterCsv } from './helpers';
import { useRoster } from './StoreContext';
import { AiChangeCard, AiIssueExplain } from './components/AiAssistPanel';
import { APP_TITLE, AppSidebar, VIEW_TITLES } from './components/AppSidebar';
import { HelpIcon } from './components/Icons';
import { Modal } from './components/Modal';
import { Tour, type TourMode } from './components/Tour';
import { markTourSeen, readTourSeen } from './components/tourSteps';
import { BrandsView } from './views/BrandsView';
import { CalendarView } from './views/CalendarView';
import { ChangesView } from './views/ChangesView';
import { CoverageView } from './views/CoverageView';
import { EmployeesView } from './views/EmployeesView';
import { IssuesView } from './views/IssuesView';
import { PodsView } from './views/PodsView';
import { RosterView } from './views/RosterView';
import { SettingsView } from './views/SettingsView';

export { APP_TITLE };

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
  const [tourMode, setTourMode] = useState<TourMode | null>(null);
  const [tourStep, setTourStep] = useState(0);

  useEffect(() => {
    void hydrateIndexedDb();
  }, [hydrateIndexedDb]);

  useEffect(() => {
    if (!readTourSeen()) {
      setTourMode('welcome');
    }
  }, []);

  const closeTour = () => {
    markTourSeen();
    setTourMode(null);
  };

  const startTour = () => {
    setView('roster');
    setTourStep(0);
    setTourMode('step');
  };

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
      <AppSidebar
        view={view}
        mandatoryCount={mandatoryCount}
        darkMode={darkMode}
        onSelectView={setView}
        onStartTour={startTour}
        onToggleDarkMode={toggleDarkMode}
      />

      <main id="main-content" tabIndex={-1}>
        <header className="top">
          <h1>{VIEW_TITLES[view]}</h1>
          <button
            type="button"
            className="btn sm tour-mob"
            aria-label="Take tour"
            title="Take tour"
            onClick={startTour}
          >
            <HelpIcon />
          </button>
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
            <button type="button" className="btn" data-tour="undo" onClick={undo}>
              Undo
            </button>
          )}
          <button
            type="button"
            className="btn"
            data-tour="exports"
            aria-label="Export CSV"
            onClick={downloadCsv}
          >
            <span className="hide-md">Export </span>CSV
          </button>
          <button
            type="button"
            className="btn"
            aria-label="Print or export PDF"
            onClick={() => window.print()}
          >
            <span className="hide-md">Print / </span>PDF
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

      <Tour
        mode={tourMode}
        stepIndex={tourStep}
        onStart={startTour}
        onStepChange={setTourStep}
        onClose={closeTour}
      />

      {toastMessage && (
        <div className="toast" role="status" aria-live="polite">
          {toastMessage}
        </div>
      )}
    </div>
  );
}
