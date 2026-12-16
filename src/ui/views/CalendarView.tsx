import { useState } from 'react';
import { formatMonthLabel, formatShortDate, STATUS_LABELS } from '../helpers';
import { useRoster } from '@/ui/StoreContext';
import { Modal } from '../components/Modal';

export function CalendarView() {
  const app = useRoster((s) => s.app);
  const saveHoliday = useRoster((s) => s.saveHoliday);
  const deleteHoliday = useRoster((s) => s.deleteHoliday);
  const addLeave = useRoster((s) => s.addLeave);
  const deleteLeave = useRoster((s) => s.deleteLeave);
  const showToast = useRoster((s) => s.showToast);

  const [holOpen, setHolOpen] = useState(false);
  const [holDate, setHolDate] = useState(`${app.month}-15`);
  const [holName, setHolName] = useState('');

  const [leaveOpen, setLeaveOpen] = useState(false);
  const [lEmp, setLEmp] = useState(app.employees[0]?.id ?? '');
  const [lFrom, setLFrom] = useState(`${app.month}-10`);
  const [lTo, setLTo] = useState(`${app.month}-10`);
  const [lType, setLType] = useState<'L' | 'CO'>('L');

  const empById = new Map(app.employees.map((e) => [e.id, e]));
  const holidays = [...app.holidays].sort((a, b) => a.date.localeCompare(b.date));
  const leaves = app.leaves
    .filter((l) => l.date.startsWith(app.month))
    .sort((a, b) => a.date.localeCompare(b.date) || a.employeeId.localeCompare(b.employeeId));

  return (
    <>
      <div className="cols" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))' }}>
        <div className="card flush">
          <div className="fxh" style={{ padding: '12px 16px 0' }}>
            <h3 style={{ margin: 0 }}>Public holidays</h3>
            <span className="sp" />
            <button type="button" className="btn sm pri" onClick={() => setHolOpen(true)}>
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
                  <td className="r">
                    <button
                      type="button"
                      className="btn sm ghost danger"
                      aria-label={`Remove ${h.name}`}
                      onClick={() => deleteHoliday(h.date)}
                    >
                      ✕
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
            <button type="button" className="btn sm pri" onClick={() => setLeaveOpen(true)}>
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
                    <td className="r">
                      <button
                        type="button"
                        className="btn sm ghost danger"
                        aria-label={`Remove leave ${l.employeeId} ${l.date}`}
                        onClick={() => deleteLeave(l.employeeId, l.date)}
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {holOpen && (
        <Modal
          title="Add public holiday"
          onClose={() => setHolOpen(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setHolOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn pri"
                onClick={() => {
                  if (!holDate) {
                    showToast('Pick a date');
                    return;
                  }
                  saveHoliday(holDate, holName.trim() || 'Holiday');
                  setHolOpen(false);
                }}
              >
                Save
              </button>
            </>
          }
        >
          <div className="f">
            <label className="l" htmlFor="hol-d">
              Date
            </label>
            <input
              id="hol-d"
              type="date"
              value={holDate}
              onChange={(ev) => setHolDate(ev.target.value)}
            />
          </div>
          <div className="f">
            <label className="l" htmlFor="hol-n">
              Name
            </label>
            <input id="hol-n" value={holName} onChange={(ev) => setHolName(ev.target.value)} />
          </div>
        </Modal>
      )}

      {leaveOpen && (
        <Modal
          title="Add leave / comp-off"
          onClose={() => setLeaveOpen(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setLeaveOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn pri"
                onClick={() => {
                  if (!lFrom) {
                    showToast('Pick dates');
                    return;
                  }
                  addLeave(lEmp || (app.employees[0]?.id ?? ''), lFrom, lTo || lFrom, lType);
                  setLeaveOpen(false);
                }}
              >
                Save
              </button>
            </>
          }
        >
          <div className="f">
            <label className="l" htmlFor="lv-emp">
              Employee
            </label>
            <select id="lv-emp" value={lEmp} onChange={(ev) => setLEmp(ev.target.value)}>
              {app.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </div>
          <div className="row2">
            <div className="f">
              <label className="l" htmlFor="lv-from">
                From
              </label>
              <input
                id="lv-from"
                type="date"
                value={lFrom}
                onChange={(ev) => setLFrom(ev.target.value)}
              />
            </div>
            <div className="f">
              <label className="l" htmlFor="lv-to">
                To
              </label>
              <input
                id="lv-to"
                type="date"
                value={lTo}
                onChange={(ev) => setLTo(ev.target.value)}
              />
            </div>
          </div>
          <div className="f">
            <label className="l" htmlFor="lv-type">
              Type
            </label>
            <select
              id="lv-type"
              value={lType}
              onChange={(ev) => setLType(ev.target.value as 'L' | 'CO')}
            >
              <option value="L">Leave</option>
              <option value="CO">Comp-off</option>
            </select>
          </div>
        </Modal>
      )}
    </>
  );
}
