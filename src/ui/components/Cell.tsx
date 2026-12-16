import type { Status } from '@/domain';
import { STATUS_LABELS } from '../helpers';

interface EmployeeCellArgs {
  key?: string;
  employeeId: string;
  date: string;
  status: Status | undefined;
  isLocked: boolean;
  coverLabel: string | null;
  isWeekend: boolean;
}

export function renderEmployeeCell({
  key,
  employeeId,
  date,
  status,
  isLocked,
  coverLabel,
  isWeekend,
}: EmployeeCellArgs) {
  const isCover = status === 'W' && coverLabel !== null;
  const cls = `c ${isCover ? 's-C' : `s-${status ?? 'x'}`}${isLocked ? ' lk' : ''}`;
  const text = isCover ? 'C' : (status ?? '·');
  const title = isCover ? `Covering ${coverLabel}` : status ? STATUS_LABELS[status] : 'Unplanned';

  return (
    <td key={key} className={isWeekend ? 'wkd' : undefined}>
      <button
        type="button"
        className={cls}
        title={title}
        data-emp={employeeId}
        data-date={date}
        aria-label={title}
      >
        {text}
      </button>
    </td>
  );
}

interface CoverageCellProps {
  processId: string;
  date: string;
  required: number;
  have: number;
  hasBackups: boolean;
  isWeekend: boolean;
  onClick: (processId: string, date: string, x: number, y: number) => void;
}

export function CoverageCell({
  processId,
  date,
  required,
  have,
  hasBackups,
  isWeekend,
  onClick,
}: CoverageCellProps) {
  if (required <= 0) {
    return (
      <td className={isWeekend ? 'wkd' : ''}>
        <div className="c cl">–</div>
      </td>
    );
  }
  const gap = have < required;
  return (
    <td className={isWeekend ? 'wkd' : ''}>
      <button
        type="button"
        className={`c ${gap ? 'gap' : 'ok'}`}
        onClick={(ev) => onClick(processId, date, ev.clientX, ev.clientY)}
      >
        {have}/{required}
        {hasBackups && !gap ? <i /> : null}
      </button>
    </td>
  );
}
