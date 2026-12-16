import { cellKey, daysOf, dowOf } from '@/domain';
import type { AppState, Process, Status } from '@/domain';

export const DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const DOW_LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
export const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;
export const MONTH_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const STATUS_LABELS: Record<Status, string> = {
  W: 'Working',
  WO: 'Weekly off',
  PH: 'Public holiday',
  L: 'Leave',
  CO: 'Comp-off',
};

export function formatShortDate(date: string): string {
  const parts = date.split('-').map(Number);
  const dow = DOW_SHORT[dowOf(date)] ?? '';
  const mon = MONTH_SHORT[(parts[1] ?? 1) - 1] ?? '';
  return `${dow} ${parts[2] ?? ''} ${mon}`;
}

export function formatMonthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTH_FULL[(m ?? 1) - 1] ?? ''} ${y ?? ''}`;
}

export function calendarLabel(proc: Process): string {
  const c = proc.calendar;
  if (c.days.length === 7) {
    return c.phOff ? 'Daily · PH off' : '365 days';
  }
  if (c.days.length === 6 && !c.days.includes(0)) {
    return c.phOff ? 'Sun & PH off' : 'Sun off';
  }
  const dayNames = c.days.map((i) => (DOW_SHORT[i] ?? '').slice(0, 2)).join(' ');
  return `${dayNames}${c.phOff ? ' · PH off' : ''}`;
}

export function nextEntityId(
  prefix: string,
  items: readonly { id: string }[],
  minWidth = 2,
): string {
  let max = 0;
  for (const item of items) {
    const num = Number.parseInt(item.id.slice(prefix.length), 10);
    if (!Number.isNaN(num) && num > max) {
      max = num;
    }
  }
  return prefix + String(max + 1).padStart(minWidth, '0');
}

function csvCell(val: string): string {
  return `"${val.replace(/"/g, '""')}"`;
}

export function buildRosterCsv(state: AppState): string {
  const days = daysOf(state.month);
  const podMap = new Map(state.pods.map((p) => [p.id, p.name]));
  const procMap = new Map(state.processes.map((p) => [p.id, p]));
  const brandMap = new Map(state.brands.map((b) => [b.id, b.name]));
  const coverKeys = new Set(state.covers.map((c) => cellKey(c.employeeId, c.date)));

  const header = [
    'Employee',
    'Pod',
    'Allocation',
    ...days.map((d) => `${d.slice(8)} ${DOW_SHORT[dowOf(d)] ?? ''}`),
  ];
  const rows: string[][] = [header];

  for (const emp of state.employees) {
    const allocLabel = emp.allocations
      .map((pid) => {
        const proc = procMap.get(pid);
        if (!proc) return '';
        return `${brandMap.get(proc.brandId) ?? proc.brandId} ${proc.name}`;
      })
      .filter(Boolean)
      .join(' | ');

    const cells = days.map((d) => {
      const k = cellKey(emp.id, d);
      const st = state.roster[k] ?? '';
      return st === 'W' && coverKeys.has(k) ? 'W+Cover' : st;
    });
    rows.push([emp.name, podMap.get(emp.podId) ?? '', allocLabel, ...cells]);
  }

  return rows.map((r) => r.map(csvCell).join(',')).join('\n');
}
