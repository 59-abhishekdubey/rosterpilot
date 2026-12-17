import type { ViewId } from '../store';
import { HelpIcon } from './Icons';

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

export const VIEW_TITLES: Record<ViewId, string> = {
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

export interface AppSidebarProps {
  view: ViewId;
  mandatoryCount: number;
  darkMode: boolean;
  onSelectView: (view: ViewId) => void;
  onStartTour: () => void;
  onToggleDarkMode: () => void;
}

/** Primary left sidebar navigation and theme/tour controls. */
export function AppSidebar({
  view,
  mandatoryCount,
  darkMode,
  onSelectView,
  onStartTour,
  onToggleDarkMode,
}: AppSidebarProps) {
  return (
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
            data-tour={item.id}
            aria-current={view === item.id ? 'page' : undefined}
            className={`nav${view === item.id ? ' on' : ''}`}
            onClick={() => onSelectView(item.id)}
          >
            {item.label}
            {item.id === 'issues' && mandatoryCount > 0 && (
              <span className="n">{mandatoryCount}</span>
            )}
          </button>
        ),
      )}
      <div className="foot">
        <button
          type="button"
          className="btn sm tour-btn"
          aria-label="Take tour"
          title="Take tour"
          onClick={onStartTour}
        >
          <HelpIcon />
          <span>Take tour</span>
        </button>
        <button type="button" className="btn sm" onClick={onToggleDarkMode}>
          {darkMode ? 'Light mode' : 'Dark mode'}
        </button>
      </div>
    </aside>
  );
}
