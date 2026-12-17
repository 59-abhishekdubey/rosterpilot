import type { MouseEventHandler, ReactNode } from 'react';
import { dowOf } from '@/domain';
import type { Holiday } from '@/domain';
import { DOW_SHORT, formatShortDate } from '../helpers';
import { LockDotIcon } from './Icons';

interface GridProps {
  days: readonly string[];
  holidays: readonly Holiday[];
  topRows?: ReactNode;
  onBodyClick?: MouseEventHandler<HTMLTableSectionElement>;
  children: ReactNode;
}

export function RosterGrid({ days, holidays, topRows, onBodyClick, children }: GridProps) {
  const holidayMap = new Map(holidays.map((h) => [h.date, h.name]));

  return (
    <div className="gw" data-tour="roster-grid">
      <table className="g">
        <thead>
          <tr>
            <th className="sticky" />
            {days.map((d) => {
              const w = dowOf(d);
              const hol = holidayMap.get(d);
              const wkd = w === 0 || w === 6 ? 'wkd' : '';
              return (
                <th
                  key={d}
                  className={`dh ${wkd}${hol ? ' hol' : ''}`}
                  title={`${formatShortDate(d)}${hol ? ` · ${hol}` : ''}`}
                >
                  <div>{Number(d.slice(8))}</div>
                  <div>{DOW_SHORT[w]?.[0]}</div>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody onClick={onBodyClick}>
          {topRows}
          {children}
        </tbody>
      </table>
    </div>
  );
}

export function GridLegend() {
  return (
    <div className="legend">
      <span>
        <span className="c s-W">W</span>Working
      </span>
      <span>
        <span className="c s-WO">WO</span>Weekly off
      </span>
      <span>
        <span className="c s-PH">PH</span>Holiday off
      </span>
      <span>
        <span className="c s-L">L</span>Leave
      </span>
      <span>
        <span className="c s-CO">CO</span>Comp-off
      </span>
      <span>
        <span className="c s-C">C</span>Backup cover
      </span>
      <span>
        <span className="c gap">0/1</span>Gap
      </span>
      <span>
        <LockDotIcon /> manual edit
      </span>
    </div>
  );
}
