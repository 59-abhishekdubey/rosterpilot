import { useState } from 'react';
import type { Holiday, Leave } from '@/domain';
import { formatMonthLabel, formatShortDate, STATUS_LABELS } from '../helpers';
import { useRoster } from '@/ui/StoreContext';
import { HolidayFormModal, LeaveFormModal } from '../components/CalendarModals';
import { CloseIcon } from '../components/Icons';

export function CalendarView() {
  const app = useRoster((s) => s.app);
  const impact = useRoster((s) => s.impact);
  const canUndo = useRoster((s) => s.canUndo);
  const editHoliday = useRoster((s) => s.editHoliday);
  const deleteHoliday = useRoster((s) => s.deleteHoliday);
  const addLeave = useRoster((s) => s.addLeave);
  const editLeave = useRoster((s) => s.editLeave);
  const deleteLeave = useRoster((s) => s.deleteLeave);
  const undo = useRoster((s) => s.undo);
  const setView = useRoster((s) => s.setView);
  const showToast = useRoster((s) => s.showToast);

  const [holEdit, setHolEdit] = useState<Holiday | 'new' | null>(null);
  const [leaveModal, setLeaveModal] = useState<Leave | 'new' | null>(null);

  const empById = new Map(app.employees.map((e) => [e.id, e]));
  const procById = new Map(app.processes.map((p) => [p.id, p]));
  const brandById = new Map(app.brands.map((b) => [b.id, b]));
  const holidays = [...app.holidays].sort((a, b) => a.date.localeCompare(b.date));
  const leaves = app.leaves
    .filter((l) => l.date.startsWith(app.month))
    .sort((a, b) => a.date.localeCompare(b.date) || a.employeeId.localeCompare(b.employeeId));

  const openHolidayModal = (target: Holiday | 'new') => setHolEdit(target);
  const openLeaveModal = (target: Leave | 'new') => setLeaveModal(target);

  const newGapCount = impact
    ? impact.newIssues
        .filter((i) => i.category === 'Coverage')
        .reduce((sum, i) => sum + (i.dates?.length ?? 0), 0)
    : 0;

  return (
    <>
      {impact && (
        <div className="imp">
          <div className="iph">
            <b>Impact: {impact.title}</b>
            {newGapCount > 0 ? (
              <span className="tag er">
                {newGapCount} gap{newGapCount > 1 ? 's' : ''} introduced
              </span>
            ) : (
              <span className="tag okt">No new coverage gaps</span>
            )}
            {impact.resolved.length > 0 && (
              <span className="tag okt">{impact.resolved.length} resolved</span>
            )}
            <span className="sp" />
            {newGapCount > 0 && (
              <button type="button" className="btn sm" onClick={() => setView('changes')}>
                View fixes
              </button>
            )}
            {canUndo && (
              <button type="button" className="btn sm" onClick={undo}>
                Undo
              </button>
            )}
          </div>
          {impact.newIssues.map((iss, idx) => {
            const proc = iss.processId ? procById.get(iss.processId) : undefined;
            const brandName = proc ? (brandById.get(proc.brandId)?.name ?? '') : '';
            return (
              <div key={`${iss.id}-${idx}`} className="sub" style={{ marginTop: 4 }}>
                {brandName ? `${brandName} · ${proc?.name ?? ''} — ` : ''}
                {iss.title}
              </div>
            );
          })}
        </div>
      )}

      <div
        className="cols"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(380px, 100%), 1fr))' }}
      >
        <div className="card flush">
          <div className="fxh" style={{ padding: '12px 16px 0' }}>
            <h3 style={{ margin: 0 }}>Public holidays</h3>
            <span className="sp" />
            <button
              type="button"
              className="btn sm pri"
              aria-label="Add public holiday"
              onClick={() => openHolidayModal('new')}
            >
              Add
            </button>
          </div>
          <table className="tbl">
            <tbody>
              {holidays.map((h) => (
                <tr key={h.date}>
                  <td>
                    {formatShortDate(h.date)} {h.date.slice(0, 4)}
                  </td>
                  <td>{h.name}</td>
                  <td className="r" style={{ whiteSpace: 'nowrap' }}>
                    <button
                      type="button"
                      className="btn sm ghost"
                      aria-label={`Edit ${h.name}`}
                      onClick={() => openHolidayModal(h)}
                    >
                      Edit
                    </button>{' '}
                    <button
                      type="button"
                      className="btn sm ghost danger"
                      aria-label={`Remove ${h.name}`}
                      onClick={() => deleteHoliday(h.date)}
                    >
                      <CloseIcon />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card flush">
          <div className="fxh" style={{ padding: '12px 16px 0' }}>
            <h3 style={{ margin: 0 }}>Leaves &amp; comp-offs · {formatMonthLabel(app.month)}</h3>
            <span className="sp" />
            <button
              type="button"
              className="btn sm pri"
              aria-label="Add leave or comp-off"
              onClick={() => openLeaveModal('new')}
            >
              Add
            </button>
          </div>
          <table className="tbl">
            <tbody>
              {leaves.length === 0 ? (
                <tr>
                  <td className="sub">None this month.</td>
                </tr>
              ) : (
                leaves.map((l) => (
                  <tr key={`${l.employeeId}-${l.date}`}>
                    <td>{formatShortDate(l.date)}</td>
                    <td>{empById.get(l.employeeId)?.name ?? l.employeeId}</td>
                    <td>
                      <span className={`tag ${l.type === 'L' ? 'pf' : ''}`}>
                        {STATUS_LABELS[l.type]}
                      </span>
                    </td>
                    <td className="r" style={{ whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn sm ghost"
                        aria-label={`Edit leave ${l.employeeId} ${l.date}`}
                        onClick={() => openLeaveModal(l)}
                      >
                        Edit
                      </button>{' '}
                      <button
                        type="button"
                        className="btn sm ghost danger"
                        aria-label={`Remove leave ${l.employeeId} ${l.date}`}
                        onClick={() => deleteLeave(l.employeeId, l.date)}
                      >
                        <CloseIcon />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {holEdit !== null && (
        <HolidayFormModal
          key={holEdit === 'new' ? 'hol-new' : `hol-${holEdit.date}`}
          target={holEdit}
          defaultMonth={app.month}
          onClose={() => setHolEdit(null)}
          onSave={editHoliday}
          onError={showToast}
        />
      )}

      {leaveModal !== null && (
        <LeaveFormModal
          key={
            leaveModal === 'new' ? 'leave-new' : `leave-${leaveModal.employeeId}-${leaveModal.date}`
          }
          target={leaveModal}
          defaultMonth={app.month}
          employees={app.employees}
          onClose={() => setLeaveModal(null)}
          onAdd={addLeave}
          onEdit={editLeave}
          onError={showToast}
        />
      )}
    </>
  );
}
