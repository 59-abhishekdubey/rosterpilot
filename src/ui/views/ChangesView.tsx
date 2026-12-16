import { useState, type ReactNode } from 'react';
import { dateRange } from '@/domain';
import { requirement, workersOn } from '@/engine';
import { formatShortDate, STATUS_LABELS } from '../helpers';
import { useRoster } from '@/ui/StoreContext';
import { FixPanel } from '../components/FixPanel';

interface ChangesViewProps {
  aiSlot?: ReactNode;
}

export function ChangesView({ aiSlot }: ChangesViewProps) {
  const app = useRoster((s) => s.app);
  const impact = useRoster((s) => s.impact);
  const applyOps = useRoster((s) => s.applyOps);
  const undo = useRoster((s) => s.undo);
  const autoFillGaps = useRoster((s) => s.autoFillGaps);
  const showToast = useRoster((s) => s.showToast);

  const defaultDate = `${app.month}-10`;
  const [leaveEmpId, setLeaveEmpId] = useState(app.employees[0]?.id ?? '');
  const [leaveFrom, setLeaveFrom] = useState(defaultDate);
  const [leaveTo, setLeaveTo] = useState(defaultDate);
  const [leaveType, setLeaveType] = useState<'L' | 'CO'>('L');

  const [reqProcId, setReqProcId] = useState(app.processes[0]?.id ?? '');
  const [reqFrom, setReqFrom] = useState(defaultDate);
  const [reqTo, setReqTo] = useState(defaultDate);
  const [reqMin, setReqMin] = useState(2);

  const podById = new Map(app.pods.map((p) => [p.id, p]));
  const brandById = new Map(app.brands.map((b) => [b.id, b]));
  const procById = new Map(app.processes.map((p) => [p.id, p]));
  const empById = new Map(app.employees.map((e) => [e.id, e]));

  const activeEmpId = empById.has(leaveEmpId) ? leaveEmpId : (app.employees[0]?.id ?? '');
  const activeProcId = procById.has(reqProcId) ? reqProcId : (app.processes[0]?.id ?? '');

  const stillGaps: { processId: string; date: string }[] = [];
  let introducedCount = 0;
  if (impact) {
    for (const iss of impact.newIssues) {
      if (iss.category !== 'Coverage' || !iss.processId) continue;
      for (const g of iss.dates ?? []) {
        introducedCount++;
        const proc = procById.get(iss.processId);
        if (proc) {
          const need = requirement(proc, g.date, app.holidays);
          if (need > 0 && workersOn(app, proc, g.date).total < need) {
            stillGaps.push({ processId: iss.processId, date: g.date });
          }
        }
      }
    }
  }

  return (
    <>
      <p className="sub" style={{ marginTop: 0 }}>
        Apply a change to the generated roster without rebuilding it. The engine flags the coverage
        gaps it creates (across all brands the person handles) and proposes fixes.
      </p>

      {aiSlot}

      <div className="cols">
        <div className="card">
          <h3>Employee becomes unavailable</h3>
          <div className="f" style={{ marginTop: 8 }}>
            <label className="l" htmlFor="chg-emp">
              Employee
            </label>
            <select
              id="chg-emp"
              value={activeEmpId}
              onChange={(ev) => setLeaveEmpId(ev.target.value)}
            >
              {app.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} — {podById.get(e.podId)?.name ?? ''}
                </option>
              ))}
            </select>
          </div>
          <div className="row2" style={{ marginTop: 8 }}>
            <div className="f">
              <label className="l" htmlFor="chg-lfrom">
                From
              </label>
              <input
                id="chg-lfrom"
                type="date"
                value={leaveFrom}
                onChange={(ev) => setLeaveFrom(ev.target.value)}
              />
            </div>
            <div className="f">
              <label className="l" htmlFor="chg-lto">
                To
              </label>
              <input
                id="chg-lto"
                type="date"
                value={leaveTo}
                onChange={(ev) => setLeaveTo(ev.target.value)}
              />
            </div>
          </div>
          <div className="f" style={{ margin: '8px 0' }}>
            <label className="l" htmlFor="chg-ltype">
              Type
            </label>
            <select
              id="chg-ltype"
              value={leaveType}
              onChange={(ev) => setLeaveType(ev.target.value as 'L' | 'CO')}
            >
              <option value="L">Leave</option>
              <option value="CO">Comp-off</option>
            </select>
          </div>
          <button
            type="button"
            className="btn pri"
            onClick={() => {
              if (!activeEmpId || !leaveFrom) {
                showToast('Pick a date');
                return;
              }
              const to = leaveTo >= leaveFrom ? leaveTo : leaveFrom;
              const dates = dateRange(leaveFrom, to);
              const emp = empById.get(activeEmpId);
              const title = `${emp?.name ?? activeEmpId} · ${STATUS_LABELS[leaveType]} ${formatShortDate(leaveFrom)}${to > leaveFrom ? ` – ${formatShortDate(to)}` : ''}`;
              applyOps(
                dates.map((date) => ({
                  kind: 'AddLeave',
                  employeeId: activeEmpId,
                  date,
                  type: leaveType,
                })),
                title,
              );
            }}
          >
            Apply &amp; analyse
          </button>
        </div>

        <div className="card">
          <h3>New brand requirement</h3>
          <div className="f" style={{ marginTop: 8 }}>
            <label className="l" htmlFor="chg-proc">
              Process
            </label>
            <select
              id="chg-proc"
              value={activeProcId}
              onChange={(ev) => setReqProcId(ev.target.value)}
            >
              {app.processes.map((p) => (
                <option key={p.id} value={p.id}>
                  {brandById.get(p.brandId)?.name ?? ''} · {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="row2" style={{ marginTop: 8 }}>
            <div className="f">
              <label className="l" htmlFor="chg-rfrom">
                From
              </label>
              <input
                id="chg-rfrom"
                type="date"
                value={reqFrom}
                onChange={(ev) => setReqFrom(ev.target.value)}
              />
            </div>
            <div className="f">
              <label className="l" htmlFor="chg-rto">
                To
              </label>
              <input
                id="chg-rto"
                type="date"
                value={reqTo}
                onChange={(ev) => setReqTo(ev.target.value)}
              />
            </div>
          </div>
          <div className="f" style={{ margin: '8px 0' }}>
            <label className="l" htmlFor="chg-min">
              Minimum staff on these dates
            </label>
            <input
              id="chg-min"
              type="number"
              min={0}
              value={reqMin}
              onChange={(ev) => setReqMin(Math.max(0, Number(ev.target.value) || 0))}
            />
          </div>
          <button
            type="button"
            className="btn pri"
            onClick={() => {
              if (!activeProcId || !reqFrom) {
                showToast('Pick a date');
                return;
              }
              const to = reqTo >= reqFrom ? reqTo : reqFrom;
              const dates = dateRange(reqFrom, to);
              const proc = procById.get(activeProcId);
              const brandName = proc ? (brandById.get(proc.brandId)?.name ?? '') : '';
              const title = `${brandName} · ${proc?.name ?? ''} needs ${reqMin} staff ${formatShortDate(reqFrom)}${to > reqFrom ? ` – ${formatShortDate(to)}` : ''}`;
              applyOps(
                dates.map((date) => ({
                  kind: 'SetMinStaff',
                  processId: activeProcId,
                  minStaff: reqMin,
                  date,
                })),
                title,
              );
            }}
          >
            Apply &amp; analyse
          </button>
        </div>
      </div>

      {impact && (
        <div className="card">
          <div className="fxh">
            <h3 style={{ margin: 0 }}>Impact: {impact.title}</h3>
            <span className={`tag ${stillGaps.length > 0 ? 'er' : 'okt'}`}>
              {introducedCount} gap{introducedCount === 1 ? '' : 's'} introduced ·{' '}
              {Math.max(0, introducedCount - stillGaps.length)} resolved
            </span>
            <span className="sp" />
            <button type="button" className="btn sm" onClick={undo}>
              Undo change
            </button>
            {stillGaps.length > 0 && (
              <button
                type="button"
                className="btn sm pri"
                onClick={() => autoFillGaps(impact.affectedDates)}
              >
                Auto-resolve all
              </button>
            )}
          </div>
          {stillGaps.length === 0 ? (
            <div className="ps ok" style={{ padding: '8px 0' }}>
              All coverage requirements are met. Remaining staff or backups absorb this change.
            </div>
          ) : (
            <>
              {stillGaps.slice(0, 12).map((g) => (
                <FixPanel key={`${g.processId}-${g.date}`} processId={g.processId} date={g.date} />
              ))}
              {stillGaps.length > 12 && (
                <div className="sub">+ {stillGaps.length - 12} more in Issues</div>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
