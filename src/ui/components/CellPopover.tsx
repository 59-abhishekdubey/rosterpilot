import { useState } from 'react';
import { cellKey } from '@/domain';
import type { Status } from '@/domain';
import { requirement, workersOn } from '@/engine';
import { formatShortDate, STATUS_LABELS } from '../helpers';
import { useRoster } from '@/ui/StoreContext';
import { CheckIcon } from './Icons';
import { Popover } from './Popover';

export type CellPopTarget =
  | { kind: 'emp'; employeeId: string; date: string; x: number; y: number }
  | { kind: 'cov'; processId: string; date: string; x: number; y: number };

interface CellPopoverProps {
  target: CellPopTarget;
  onClose: () => void;
  onOpenFix: (processId: string, date: string) => void;
}

export function CellPopover({ target, onClose, onOpenFix }: CellPopoverProps) {
  const app = useRoster((s) => s.app);
  const applyOp = useRoster((s) => s.applyOp);
  const showToast = useRoster((s) => s.showToast);
  const [coverPick, setCoverPick] = useState('');

  const brandById = new Map(app.brands.map((b) => [b.id, b]));
  const procById = new Map(app.processes.map((p) => [p.id, p]));
  const empById = new Map(app.employees.map((e) => [e.id, e]));

  if (target.kind === 'emp') {
    const e = empById.get(target.employeeId);
    if (!e) return null;
    const k = cellKey(e.id, target.date);
    const st = app.roster[k];
    const hasLeave = app.leaves.some((l) => l.employeeId === e.id && l.date === target.date);
    const covs = app.covers.filter((c) => c.employeeId === e.id && c.date === target.date);
    const gapProcs = app.processes.filter((p) => {
      if (e.allocations.includes(p.id)) return false;
      const req = requirement(p, target.date, app.holidays);
      return req > 0 && workersOn(app, p, target.date).total < req;
    });
    const selProcId = coverPick || gapProcs[0]?.id || '';

    return (
      <Popover x={target.x} y={target.y} label="Employee cell actions" onClose={onClose}>
        <div className="pt">{e.name}</div>
        <div className="ps">
          {formatShortDate(target.date)}
          {hasLeave ? ' · leave locked' : app.locked[k] ? ' · manual edit' : ''}
        </div>
        {(['W', 'WO', 'PH', 'L', 'CO'] as Status[]).map((x) => {
          const disabled = hasLeave && x !== 'L' && x !== 'CO';
          return (
            <button
              key={x}
              type="button"
              disabled={disabled}
              title={disabled ? 'Remove approved leave first' : undefined}
              className={`pi${x === st ? ' on' : ''}`}
              onClick={() => {
                const res =
                  x === 'L' || x === 'CO'
                    ? applyOp({ kind: 'AddLeave', employeeId: e.id, date: target.date, type: x })
                    : applyOp({
                        kind: 'SetStatus',
                        employeeId: e.id,
                        date: target.date,
                        status: x,
                      });
                const gaps = res.newIssues.filter((i) => i.category === 'Coverage').length;
                showToast(gaps > 0 ? `${gaps} new coverage gap — see Issues` : 'Updated');
                onClose();
              }}
            >
              <span>
                <span
                  className={`c s-${x}`}
                  style={{
                    margin: 0,
                    display: 'inline-grid',
                    width: 12,
                    height: 12,
                    verticalAlign: '-2px',
                  }}
                />{' '}
                {STATUS_LABELS[x]}
              </span>
              {x === st ? <CheckIcon /> : null}
            </button>
          );
        })}
        {hasLeave && (
          <button
            type="button"
            className="pi"
            onClick={() => {
              applyOp({ kind: 'RemoveLeave', employeeId: e.id, date: target.date });
              showToast('Leave removed');
              onClose();
            }}
          >
            <span>Remove leave</span>
          </button>
        )}
        {covs.length > 0 && (
          <>
            <div className="ps">Covering</div>
            {covs.map((c) => {
              const p = procById.get(c.processId);
              return (
                <div key={c.processId} className="pi">
                  <span>
                    {p ? `${brandById.get(p.brandId)?.name ?? ''} · ${p.name}` : c.processId}
                  </span>
                </div>
              );
            })}
          </>
        )}
        {st === 'W' && gapProcs.length > 0 && (
          <>
            <div className="ps">Assign backup cover for a gap</div>
            <div style={{ padding: '0 6px 6px' }}>
              <select
                aria-label="Process to cover"
                style={{ width: '100%' }}
                value={selProcId}
                onChange={(ev) => setCoverPick(ev.target.value)}
              >
                {gapProcs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {brandById.get(p.brandId)?.name ?? ''} · {p.name} (
                    {workersOn(app, p, target.date).total}/
                    {requirement(p, target.date, app.holidays)})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn sm"
                style={{ marginTop: 6 }}
                onClick={() => {
                  if (!selProcId) return;
                  applyOp({
                    kind: 'AssignCover',
                    employeeId: e.id,
                    processId: selProcId,
                    date: target.date,
                  });
                  showToast('Backup cover assigned');
                  onClose();
                }}
              >
                Assign
              </button>
            </div>
          </>
        )}
      </Popover>
    );
  }

  const p = procById.get(target.processId);
  if (!p) return null;
  const req = requirement(p, target.date, app.holidays);
  const w = workersOn(app, p, target.date);
  const off = app.employees.filter(
    (e) => e.allocations.includes(p.id) && app.roster[cellKey(e.id, target.date)] !== 'W',
  );

  return (
    <Popover x={target.x} y={target.y} onClose={onClose}>
      <div className="pt">
        {brandById.get(p.brandId)?.name ?? ''} · {p.name}
      </div>
      <div className="ps">
        {formatShortDate(target.date)} · need {req}, have {w.total}
      </div>
      {w.own.map((e) => (
        <div key={e.id} className="pi">
          <span>{e.name}</span>
          <span className="tag okt">working</span>
        </div>
      ))}
      {w.covers.map((e) => (
        <div key={e.id} className="pi">
          <span>{e.name}</span>
          <span className="tag okt">backup</span>
        </div>
      ))}
      {off.map((e) => {
        const st = app.roster[cellKey(e.id, target.date)];
        return (
          <div key={e.id} className="pi">
            <span>{e.name}</span>
            <span className="tag">{st ? STATUS_LABELS[st] : '—'}</span>
          </div>
        );
      })}
      {w.total < req && (
        <div style={{ padding: '4px 6px' }}>
          <button
            type="button"
            className="btn sm pri"
            onClick={() => {
              onOpenFix(p.id, target.date);
              onClose();
            }}
          >
            Resolve…
          </button>
        </div>
      )}
    </Popover>
  );
}
