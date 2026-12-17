import { useCallback, useMemo, useState } from 'react';
import { cellKey, daysOf, dowOf } from '@/domain';
import { requirement, workersOn } from '@/engine';
import { calendarLabel } from '../helpers';
import { useRoster } from '@/ui/StoreContext';
import { CoverageCell } from '../components/Cell';
import { CellPopover, type CellPopTarget } from '../components/CellPopover';
import { FixPanel } from '../components/FixPanel';
import { RosterGrid } from '../components/Grid';
import { CheckIcon } from '../components/Icons';
import { Modal } from '../components/Modal';

export function CoverageView() {
  const app = useRoster((s) => s.app);
  const covPod = useRoster((s) => s.coveragePodFilter);
  const gapsOnly = useRoster((s) => s.coverageGapsOnly);
  const setCovPod = useRoster((s) => s.setCoveragePodFilter);
  const setGapsOnly = useRoster((s) => s.setCoverageGapsOnly);
  const generateRoster = useRoster((s) => s.generateRoster);

  const [pop, setPop] = useState<CellPopTarget | null>(null);
  const [fixTarget, setFixTarget] = useState<{ processId: string; date: string } | null>(null);

  const days = useMemo(() => daysOf(app.month), [app.month]);
  const brandById = useMemo(() => new Map(app.brands.map((b) => [b.id, b])), [app.brands]);

  const onCovClick = useCallback((processId: string, date: string, x: number, y: number) => {
    setPop({ kind: 'cov', processId, date, x, y });
  }, []);

  const hasRoster =
    app.employees.length > 0 &&
    days[0] !== undefined &&
    app.employees.some((e) => app.roster[cellKey(e.id, days[0]!)] !== undefined);

  if (!hasRoster) {
    return (
      <div className="empty">
        <h3>No roster yet</h3>
        <button type="button" className="btn pri" onClick={() => generateRoster(true)}>
          Generate roster
        </button>
      </div>
    );
  }

  let procs = [...app.processes].sort((a, b) =>
    (brandById.get(a.brandId)?.name ?? '').localeCompare(brandById.get(b.brandId)?.name ?? ''),
  );
  if (covPod !== 'all') {
    procs = procs.filter((p) => brandById.get(p.brandId)?.podId === covPod);
  }
  if (gapsOnly) {
    procs = procs.filter((p) =>
      days.some((d) => {
        const req = requirement(p, d, app.holidays);
        return req > 0 && workersOn(app, p, d).total < req;
      }),
    );
  }

  const topRow = (
    <tr>
      <th className="sticky">
        <div className="nm">Gaps</div>
        <div className="sub">{procs.length} processes shown</div>
      </th>
      {days.map((d) => {
        const dow = dowOf(d);
        const count = procs.filter((p) => {
          const req = requirement(p, d, app.holidays);
          return req > 0 && workersOn(app, p, d).total < req;
        }).length;
        return (
          <td key={d} className={dow === 0 || dow === 6 ? 'wkd' : ''}>
            <div
              className={`c ${count > 0 ? 'gap' : 'ok'}`}
              role={count === 0 ? 'img' : undefined}
              aria-label={count === 0 ? 'No gaps' : `${count} gap${count > 1 ? 's' : ''}`}
              style={{ cursor: 'default' }}
            >
              {count > 0 ? count : <CheckIcon />}
            </div>
          </td>
        );
      })}
    </tr>
  );

  return (
    <>
      <div className="bar">
        <select
          aria-label="Filter by pod"
          value={covPod}
          onChange={(ev) => setCovPod(ev.target.value)}
        >
          <option value="all">All pods</option>
          {app.pods.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <label className="chk">
          <input
            type="checkbox"
            checked={gapsOnly}
            onChange={(ev) => setGapsOnly(ev.target.checked)}
          />{' '}
          Only processes with gaps
        </label>
        <span className="sp" />
        <div className="legend">
          <span>
            <span className="c ok">2/2</span>Met
          </span>
          <span>
            <span className="c ok" style={{ position: 'relative' }}>
              1/1
              <i />
            </span>
            Met with backup
          </span>
          <span>
            <span className="c gap">0/1</span>Gap
          </span>
          <span>
            <span className="c cl">–</span>Closed
          </span>
        </div>
      </div>

      <RosterGrid days={days} holidays={app.holidays} topRows={topRow}>
        {procs.map((p) => (
          <tr key={p.id}>
            <th className="sticky">
              <div className="nm">
                {brandById.get(p.brandId)?.name ?? p.brandId} · {p.name}
              </div>
              <div className="sub">
                {calendarLabel(p)} · min {p.minStaff} · {p.shift}
              </div>
            </th>
            {days.map((d) => {
              const req = requirement(p, d, app.holidays);
              const w = workersOn(app, p, d);
              const dow = dowOf(d);
              return (
                <CoverageCell
                  key={d}
                  processId={p.id}
                  date={d}
                  required={req}
                  have={w.total}
                  hasBackups={w.covers.length > 0}
                  isWeekend={dow === 0 || dow === 6}
                  onClick={onCovClick}
                />
              );
            })}
          </tr>
        ))}
      </RosterGrid>

      {pop && (
        <CellPopover
          target={pop}
          onClose={() => setPop(null)}
          onOpenFix={(processId, date) => setFixTarget({ processId, date })}
        />
      )}

      {fixTarget && (
        <Modal title="Resolve coverage gap" wide onClose={() => setFixTarget(null)}>
          <FixPanel
            processId={fixTarget.processId}
            date={fixTarget.date}
            onResolved={() => setFixTarget(null)}
          />
        </Modal>
      )}
    </>
  );
}
