import { cellKey } from '@/domain';
import type { AppState, Brand, Employee, Process, Status } from '@/domain';
import { calendarLabel, DOW_SHORT, formatShortDate } from '../helpers';

interface EmployeeSummaryCardProps {
  employee: Employee;
  app: AppState;
  days: readonly string[];
  podName: string;
  procById: Map<string, Process>;
  brandById: Map<string, Brand>;
}

export function EmployeeSummaryCard({
  employee,
  app,
  days,
  podName,
  procById,
  brandById,
}: EmployeeSummaryCardProps) {
  const counts: Record<Status, number> = { W: 0, WO: 0, PH: 0, L: 0, CO: 0 };
  const holSet = new Set(app.holidays.map((h) => h.date));
  let phWorked = 0;

  for (const d of days) {
    const st = app.roster[cellKey(employee.id, d)];
    if (st) counts[st]++;
    if (holSet.has(d) && st === 'W') phWorked++;
  }

  const covs = app.covers
    .filter((c) => c.employeeId === employee.id && c.date.startsWith(app.month))
    .sort((a, b) => a.date.localeCompare(b.date));

  return (
    <>
      <div className="stats">
        <div className="stat">
          <b>{counts.W}</b>
          <span>Working days</span>
        </div>
        <div className="stat">
          <b>{counts.WO}</b>
          <span>Weekly offs</span>
        </div>
        <div className="stat">
          <b>{counts.PH}</b>
          <span>Public holidays off</span>
        </div>
        <div className="stat">
          <b>{counts.L}</b>
          <span>Leave days</span>
        </div>
        <div className="stat">
          <b>{counts.CO}</b>
          <span>Comp-offs taken</span>
        </div>
        <div className="stat">
          <b>{phWorked}</b>
          <span>PH worked (comp-off credit)</span>
        </div>
      </div>
      <div className="card">
        <h3>
          {employee.name}{' '}
          <span className="sub">
            · {podName} pod · {employee.weeklyOffs} weekly off/wk
            {employee.preferredOffDays.length > 0
              ? ` · prefers ${employee.preferredOffDays.map((i) => DOW_SHORT[i]).join(', ')}`
              : ''}
          </span>
        </h3>
        <div>
          {employee.allocations.length > 0 ? (
            employee.allocations.map((pid) => {
              const p = procById.get(pid);
              if (!p) return null;
              return (
                <span key={pid} className="chip">
                  {brandById.get(p.brandId)?.name ?? ''} · {p.name} · {calendarLabel(p)}
                </span>
              );
            })
          ) : (
            <span className="sub">No allocation</span>
          )}
        </div>
        {covs.length > 0 && (
          <div className="sub" style={{ marginTop: 8 }}>
            Backup cover:{' '}
            {covs
              .map((c) => {
                const p = procById.get(c.processId);
                return `${formatShortDate(c.date)} → ${
                  p ? `${brandById.get(p.brandId)?.name ?? ''} ${p.name}` : c.processId
                }`;
              })
              .join(' · ')}
          </div>
        )}
      </div>
    </>
  );
}
