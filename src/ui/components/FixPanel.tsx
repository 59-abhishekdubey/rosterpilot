import { cellKey } from '@/domain';
import { findBackupCandidates, findSwapOptions, requirement, workersOn } from '@/engine';
import { formatShortDate, STATUS_LABELS } from '../helpers';
import { useRoster } from '@/ui/StoreContext';

interface FixPanelProps {
  processId: string;
  date: string;
  onResolved?: () => void;
}

export function FixPanel({ processId, date, onResolved }: FixPanelProps) {
  const app = useRoster((s) => s.app);
  const applyOp = useRoster((s) => s.applyOp);
  const showToast = useRoster((s) => s.showToast);

  const proc = app.processes.find((p) => p.id === processId);
  if (!proc) return null;
  const brand = app.brands.find((b) => b.id === proc.brandId);
  const podById = new Map(app.pods.map((p) => [p.id, p]));
  const need = requirement(proc, date, app.holidays);
  const w = workersOn(app, proc, date);
  const gap = w.total < need;

  const assigned = app.employees.filter((e) => e.allocations.includes(proc.id));
  const unavailable = assigned.filter((e) => app.roster[cellKey(e.id, date)] !== 'W');

  const candidates = gap ? findBackupCandidates(app, proc, date).slice(0, 4) : [];
  const swaps = gap ? findSwapOptions(app, proc, date).slice(0, 3) : [];

  return (
    <div className="fx">
      <div className="fxh">
        <b>
          {brand?.name ?? proc.brandId} · {proc.name}
        </b>
        <span>{formatShortDate(date)}</span>
        <span className={`tag ${gap ? 'er' : 'okt'}`}>
          {w.total}/{need} working
        </span>
      </div>
      <div className="sub">
        {assigned.length} assigned
        {unavailable.length > 0
          ? ` · unavailable: ${unavailable
              .map((e) => {
                const st = app.roster[cellKey(e.id, date)];
                return `${e.name} (${st ? STATUS_LABELS[st] : 'unplanned'})`;
              })
              .join(', ')}`
          : ''}
        {assigned.length > 1 && gap ? ' · remaining staff cannot maintain coverage alone' : ''}
      </div>

      {!gap ? (
        <div className="ps ok">Requirement met.</div>
      ) : (
        <>
          {candidates.length > 0 && (
            <>
              <div className="fxs">Backup cover</div>
              {candidates.map((c) => (
                <div key={c.employee.id} className="cr">
                  <span>
                    <b>{c.employee.name}</b>{' '}
                    <span className="sub">
                      {podById.get(c.employee.podId)?.name ?? c.employee.podId} · load {c.load}
                      {c.sameBrand ? ' · same brand' : c.samePod ? ' · same pod' : ' · other pod'}
                    </span>
                  </span>
                  {c.eligible ? (
                    <button
                      type="button"
                      className="btn sm pri"
                      onClick={() => {
                        applyOp({
                          kind: 'AssignCover',
                          employeeId: c.employee.id,
                          processId: proc.id,
                          date,
                        });
                        showToast('Backup cover assigned');
                        onResolved?.();
                      }}
                    >
                      Assign
                    </button>
                  ) : (
                    <span>
                      <span className="tag wn">{c.reasons.join(', ')}</span>{' '}
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => {
                          applyOp({
                            kind: 'AssignCover',
                            employeeId: c.employee.id,
                            processId: proc.id,
                            date,
                          });
                          showToast('Override cover assigned');
                          onResolved?.();
                        }}
                      >
                        Override
                      </button>
                    </span>
                  )}
                </div>
              ))}
            </>
          )}

          {swaps.length > 0 && (
            <>
              <div className="fxs">Swap weekly off</div>
              {swaps.map((sw) => (
                <div key={`${sw.employee.id}-${sw.from}-${sw.to}`} className="cr">
                  <span>
                    Move <b>{sw.employee.name}</b>&apos;s off from {formatShortDate(sw.from)} to{' '}
                    {formatShortDate(sw.to)}{' '}
                    <span className="sub">
                      (gaps {sw.beforeGaps} → {sw.afterGaps})
                    </span>
                  </span>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => {
                      applyOp({
                        kind: 'SwapOff',
                        employeeId: sw.employee.id,
                        from: sw.from,
                        to: sw.to,
                      });
                      showToast('Weekly off swapped');
                      onResolved?.();
                    }}
                  >
                    Apply
                  </button>
                </div>
              ))}
            </>
          )}

          {candidates.length === 0 && swaps.length === 0 && (
            <div className="cr">
              <span className="sub">
                No automatic resolution. Options: allocate another employee to this process, lower
                the minimum for this day, or move leave. Flagged for the operations manager.
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
