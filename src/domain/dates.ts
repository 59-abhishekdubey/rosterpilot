const ISO_DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ISO_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Check whether a string is a real YYYY-MM-DD calendar date in UTC. */
export function isValidIsoDate(date: string): boolean {
  if (!ISO_DATE_RE.test(date)) {
    return false;
  }
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === (m ?? 1) - 1 && dt.getUTCDate() === d;
}

function parseUtcDate(date: string): Date {
  if (!isValidIsoDate(date)) {
    throw new Error(`Invalid ISO date: ${date}`);
  }
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1));
}

/** Return all ISO dates ('YYYY-MM-DD') in a 'YYYY-MM' month in ascending order. */
export function daysOf(month: string): string[] {
  if (!ISO_MONTH_RE.test(month)) {
    throw new Error(`Invalid month: ${month}`);
  }
  const [year, mon] = month.split('-').map(Number);
  const count = new Date(Date.UTC(year ?? 0, mon ?? 1, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${pad2(i + 1)}`);
}

/** Return UTC day-of-week index (0=Sun..6=Sat) for an ISO date. */
export function dowOf(date: string): number {
  return parseUtcDate(date).getUTCDay();
}

/** Return Monday-first weekday index (0=Mon..6=Sun) for an ISO date. */
export function mondayIndex(date: string): number {
  return (dowOf(date) + 6) % 7;
}

/** Return the Monday ('YYYY-MM-DD') of the Mon-Sun week containing the given date. */
export function weekOf(date: string): string {
  const dt = parseUtcDate(date);
  const offset = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - offset);
  return dt.toISOString().slice(0, 10);
}

/** Group a sorted list of dates into Mon-Sun week slices. */
export function weeksOf(days: readonly string[]): string[][] {
  const groups = new Map<string, string[]>();
  for (const day of days) {
    const mon = weekOf(day);
    const list = groups.get(mon);
    if (list) {
      list.push(day);
    } else {
      groups.set(mon, [day]);
    }
  }
  return Array.from(groups.values());
}

/** Shift an ISO date by a signed number of days in UTC. */
export function addDays(date: string, delta: number): string {
  const dt = parseUtcDate(date);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

/** Return inclusive list of ISO dates from start through end. */
export function dateRange(start: string, end: string): string[] {
  const out: string[] = [];
  let cur = parseUtcDate(start);
  const last = parseUtcDate(end);
  while (cur <= last) {
    out.push(cur.toISOString().slice(0, 10));
    cur = new Date(cur.getTime());
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

/** Build the canonical roster/locked cell key `"<employeeId>|<YYYY-MM-DD>"`. */
export function cellKey(employeeId: string, date: string): string {
  return `${employeeId}|${date}`;
}

/** Parse a roster cell key back into employeeId and date. */
export function parseCellKey(key: string): { employeeId: string; date: string } {
  const sep = key.indexOf('|');
  if (sep <= 0) {
    throw new Error(`Invalid cell key: ${key}`);
  }
  const employeeId = key.slice(0, sep);
  const date = key.slice(sep + 1);
  if (!isValidIsoDate(date)) {
    throw new Error(`Invalid cell key date: ${key}`);
  }
  return { employeeId, date };
}
