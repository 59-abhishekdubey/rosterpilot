import { cellKey } from '@/domain';
import type { AppState, Brand, Process } from '@/domain';
import { requirement, workersOn } from '@/engine';
import { calendarLabel } from '../helpers';
import type { RosterScope } from '../storeTypes';
import { CoverageCell } from './Cell';
import { CheckIcon } from './Icons';

interface RosterTopRowsProps {
  scope: RosterScope;
  app: AppState;
  days: readonly string[];
  isWeekendByDay: readonly boolean[];
  gapsByDay: Map<string, number>;
  procs: readonly Process[];
  brandById: Map<string, Brand>;
  onCovClick: (processId: string, date: string, x: number, y: number) => void;
}

export function RosterTopRows({
  scope,
  app,
  days,
  isWeekendByDay,
  gapsByDay,
  procs,
  brandById,
  onCovClick,
}: RosterTopRowsProps) {
  if (scope === 'company') {
    return (
      <>
        <tr>
          <th className="sticky">
            <div className="nm">Coverage gaps</div>
            <div className="sub">processes below minimum</div>
          </th>
          {days.map((d, idx) => {
            const gaps = gapsByDay.get(d) ?? 0;
            return (
              <td key={d} className={isWeekendByDay[idx] ? 'wkd' : ''}>
                <div
                  className={`c ${gaps > 0 ? 'gap' : 'ok'}`}
                  role={gaps === 0 ? 'img' : undefined}
                  aria-label={gaps === 0 ? 'No gaps' : `${gaps} gap${gaps > 1 ? 's' : ''}`}
                  style={{ cursor: 'default' }}
                >
                  {gaps > 0 ? gaps : <CheckIcon />}
                </div>
              </td>
            );
          })}
        </tr>
        <tr>
          <th className="sticky">
            <div className="nm">Working</div>
            <div className="sub">headcount on shift</div>
          </th>
          {days.map((d, idx) => {
            let wk = 0;
            for (const e of app.employees) {
              if (app.roster[cellKey(e.id, d)] === 'W') wk++;
            }
            return (
              <td key={d} className={isWeekendByDay[idx] ? 'wkd' : ''}>
                <div className="c s-W" style={{ cursor: 'default' }}>
                  {wk}
                </div>
              </td>
            );
          })}
        </tr>
      </>
    );
  }

  return (
    <>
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
          {days.map((d, idx) => {
            const req = requirement(p, d, app.holidays);
            const w = workersOn(app, p, d);
            return (
              <CoverageCell
                key={d}
                processId={p.id}
                date={d}
                required={req}
                have={w.total}
                hasBackups={w.covers.length > 0}
                isWeekend={isWeekendByDay[idx] ?? false}
                onClick={onCovClick}
              />
            );
          })}
        </tr>
      ))}
    </>
  );
}
