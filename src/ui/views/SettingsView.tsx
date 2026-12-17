import { useRef, useState } from 'react';
import { computeFairnessReport } from '@/engine';
import { useRoster } from '@/ui/StoreContext';
import { LockDotIcon } from '../components/Icons';
import { Modal } from '../components/Modal';

export function SettingsView() {
  const app = useRoster((s) => s.app);
  const updateSettings = useRoster((s) => s.updateSettings);
  const importAppState = useRoster((s) => s.importAppState);
  const resetSample = useRoster((s) => s.resetSample);
  const showToast = useRoster((s) => s.showToast);

  const fileRef = useRef<HTMLInputElement>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const fairness = computeFairnessReport(app);

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(app, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `roster-${app.month}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div
        className="cols"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(380px, 100%), 1fr))' }}
      >
        <div className="card">
          <h3>Scheduling parameters</h3>
          <div className="f" style={{ margin: '8px 0' }}>
            <label className="l" htmlFor="set-load">
              Max processes per person per day (own + backup)
            </label>
            <input
              id="set-load"
              type="number"
              min={1}
              value={app.settings.maxLoad}
              onChange={(ev) =>
                updateSettings({ maxLoad: Math.max(1, Number(ev.target.value) || 1) })
              }
            />
          </div>
          <div className="f" style={{ margin: '8px 0' }}>
            <label className="l" htmlFor="set-streak">
              Max consecutive working days
            </label>
            <input
              id="set-streak"
              type="number"
              min={1}
              value={app.settings.maxConsecutive}
              onChange={(ev) =>
                updateSettings({ maxConsecutive: Math.max(1, Number(ev.target.value) || 1) })
              }
            />
          </div>
          <label className="chk">
            <input
              type="checkbox"
              checked={app.settings.allowCrossPod}
              onChange={(ev) => updateSettings({ allowCrossPod: ev.target.checked })}
            />
            Allow backup cover from other pods (same pod is always preferred)
          </label>

          <h3 style={{ marginTop: 18 }}>Data</h3>
          <div className="bar">
            <button type="button" className="btn" onClick={downloadJson}>
              Export JSON
            </button>
            <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
              Import JSON
            </button>
            <button type="button" className="btn danger" onClick={() => setConfirmReset(true)}>
              Reset sample data
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".json"
            style={{ display: 'none' }}
            onChange={(ev) => {
              const file = ev.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => {
                try {
                  importAppState(String(reader.result ?? ''));
                } catch {
                  showToast('Invalid roster JSON file');
                }
              };
              reader.readAsText(file);
              ev.target.value = '';
            }}
          />

          <h3 style={{ marginTop: 18 }}>Monthly fairness summary</h3>
          <div className="stats" style={{ margin: '8px 0 0' }}>
            <div className="stat">
              <b>{fairness.holidayWorkSpread}</b>
              <span>PH work spread</span>
            </div>
            <div className="stat">
              <b>{fairness.backupCoverSpread}</b>
              <span>Backup cover spread</span>
            </div>
            <div className="stat">
              <b>{fairness.weekendOffSpread}</b>
              <span>Weekend off spread</span>
            </div>
          </div>
        </div>

        <div className="card">
          <h3>Assumptions &amp; logic</h3>
          <ul style={{ paddingLeft: 18, margin: '6px 0', lineHeight: 1.7 }}>
            <li>
              Weeks run Mon–Sun; the streak check ignores the leading run in a partial first week;
              partial weeks prorate weekly offs: round(days × offs ÷ 7).
            </li>
            <li>
              A <b>process calendar</b> = operating weekdays + whether public holidays are off. An{' '}
              <b>employee schedule</b> is derived: they work if any allocated process operates.
            </li>
            <li>
              Public-holiday work (<code>phOff=false</code>) earns comp-off credit; taking{' '}
              <code>CO</code> is an extra off day and does not consume the Mon–Sun <code>WO</code>{' '}
              quota.
            </li>
            <li>Minimum staffing resolves as: date override → weekday override → default.</li>
            <li>
              Backup cover prefers same brand → same pod → other pods, respecting max load and shift
              compatibility (Night ≠ Day/Evening same day; Day + Evening allowed).
            </li>
            <li>
              Severity: <b>mandatory</b> (coverage, allocation, shift clash, broken cover) ›{' '}
              <b>rules</b> (weekly-off quota, consecutive days, overload, Night→Day rest) ›{' '}
              <b>preferences</b>.
            </li>
            <li>
              Manual edits are locked (<LockDotIcon style={{ verticalAlign: 'middle' }} />) and
              survive regeneration. Approved leaves/comp-offs always win until removed.
            </li>
          </ul>
        </div>
      </div>

      {confirmReset && (
        <Modal
          title="Reset sample data"
          onClose={() => setConfirmReset(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn pri"
                onClick={() => {
                  resetSample();
                  setConfirmReset(false);
                }}
              >
                Reset
              </button>
            </>
          }
        >
          Replace current roster and configuration with fresh sample data?
        </Modal>
      )}
    </>
  );
}
