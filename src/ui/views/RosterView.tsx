import { Fragment, useCallback, useMemo, useState, type MouseEvent } from 'react';
import { cellKey, daysOf, dowOf } from '@/domain';
import type { Employee, Process } from '@/domain';
import { formatMonthLabel } from '../helpers';
import type { RosterScope } from '../store';
import { useRoster } from '@/ui/StoreContext';
import { renderEmployeeCell } from '../components/Cell';
import { CellPopover, type CellPopTarget } from '../components/CellPopover';
import { EmployeeSummaryCard } from '../components/EmployeeSummaryCard';
import { FixPanel } from '../components/FixPanel';
import { GridLegend, RosterGrid } from '../components/Grid';
import { Modal } from '../components/Modal';
import { RosterTopRows } from '../components/RosterTopRows';

export function RosterView() {
  const app = useRoster((s) => s.app);
  const issues = useRoster((s) => s.issues);
  const scope = useRoster((s) => s.scope);
  const scopeId = useRoster((s) => s.scopeId);
  const dirty = useRoster((s) => s.dirty);
  const setScope = useRoster((s) => s.setScope);
  const generateRoster = useRoster((s) => s.generateRoster);

  const [pop, setPop] = useState<CellPopTarget | null>(null);
  const [fixTarget, setFixTarget] = useState<{ processId: string; date: string } | null>(null);

  const days = useMemo(() => daysOf(app.month), [app.month]);
  const isWeekendByDay = useMemo(
    () =>
      days.map((d) => {
        const w = dowOf(d);
        return w === 0 || w === 6;
      }),
    [days],
  );

  const hasRoster =
    app.employees.length > 0 &&
    days[0] !== undefined &&
    app.employees.some((e) => app.roster[cellKey(e.id, days[0]!)] !== undefined);

  const podById = useMemo(() => new Map(app.pods.map((p) => [p.id, p])), [app.pods]);
  const brandById = useMemo(() => new Map(app.brands.map((b) => [b.id, b])), [app.brands]);
  const procById = useMemo(() => new Map(app.processes.map((p) => [p.id, p])), [app.processes]);
  const empById = useMemo(() => new Map(app.employees.map((e) => [e.id, e])), [app.employees]);

  const gapsByDay = useMemo(() => {
    const counts = new Map<string, number>();
    for (const issue of issues) {
      if (issue.category !== 'Coverage' || !issue.dates) continue;
      for (const g of issue.dates) {
        counts.set(g.date, (counts.get(g.date) ?? 0) + 1);
      }
    }
    return counts;
  }, [issues]);

  const coverLabelByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of app.covers) {
      const k = cellKey(c.employeeId, c.date);
      const p = procById.get(c.processId);
      const label = p ? `${brandById.get(p.brandId)?.name ?? p.brandId} · ${p.name}` : c.processId;
      const existing = map.get(k);
      map.set(k, existing ? `${existing}, ${label}` : label);
    }
    return map;
  }, [app.covers, brandById, procById]);

  const onGridBodyClick = useCallback((ev: MouseEvent<HTMLTableSectionElement>) => {
    const btn = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-emp]');
    if (!btn) return;
    const employeeId = btn.dataset.emp;
    const date = btn.dataset.date;
    if (employeeId && date) {
      let x = ev.clientX;
      let y = ev.clientY;
      if (x === 0 && y === 0) {
        const rect = btn.getBoundingClientRect();
        x = Math.round(rect.left + rect.width / 2);
        y = Math.round(rect.bottom);
      }
      setPop({ kind: 'emp', employeeId, date, x, y });
    }
  }, []);

  const onCovClick = useCallback((processId: string, date: string, x: number, y: number) => {
    setPop({ kind: 'cov', processId, date, x, y });
  }, []);

  if (!hasRoster) {
    return (
      <div className="empty">
        <h3>No roster for {formatMonthLabel(app.month)}</h3>
        <p>Generate a draft from your brands, rules, leaves and holidays.</p>
        <button type="button" className="btn pri" onClick={() => generateRoster(true)}>
          Generate roster
        </button>
      </div>
    );
  }

  const scopeOptions: [string, string][] =
    scope === 'pod'
      ? app.pods.map((p) => [p.id, p.name])
      : scope === 'brand'
        ? app.brands.map((b) => [b.id, b.name])
        : scope === 'process'
          ? app.processes.map((p) => [p.id, `${brandById.get(p.brandId)?.name ?? ''} · ${p.name}`])
          : scope === 'employee'
            ? app.employees.map((e) => [e.id, e.name])
            : [];

  const activeSid =
    scope !== 'company'
      ? (scopeOptions.find((o) => o[0] === scopeId)?.[0] ?? scopeOptions[0]?.[0] ?? null)
      : null;

  const involved = (list: readonly Process[]) => {
    const pidSet = new Set(list.map((p) => p.id));
    const ids = new Set<string>();
    for (const e of app.employees) {
      if (e.allocations.some((pid) => pidSet.has(pid))) ids.add(e.id);
    }
    for (const c of app.covers) {
      if (pidSet.has(c.processId) && c.date.startsWith(app.month)) ids.add(c.employeeId);
    }
    return app.employees.filter((e) => ids.has(e.id));
  };

  let procs: Process[] = [];
  let emps: Employee[] = [];
  if (scope === 'company') {
    emps = app.employees;
  } else if (scope === 'pod') {
    procs = app.processes.filter((p) => brandById.get(p.brandId)?.podId === activeSid);
    emps = app.employees.filter((e) => e.podId === activeSid);
  } else if (scope === 'brand') {
    procs = app.processes.filter((p) => p.brandId === activeSid);
    emps = involved(procs);
  } else if (scope === 'process') {
    const p = activeSid ? procById.get(activeSid) : undefined;
    procs = p ? [p] : [];
    emps = involved(procs);
  } else if (scope === 'employee') {
    const e = activeSid ? empById.get(activeSid) : undefined;
    emps = e ? [e] : [];
  }

  const renderEmpRow = (e: Employee) => {
    const allocLabel =
      e.allocations
        .map((pid) => {
          const p = procById.get(pid);
          if (!p) return '';
          const bName = brandById.get(p.brandId)?.name.split(' ')[0] ?? '';
          return `${bName} ${p.name}`;
        })
        .filter(Boolean)
        .join(', ') || 'No allocation';
    const isLead = podById.get(e.podId)?.leadId === e.id;

    const prefix = `${e.id}|`;
    return (
      <tr key={e.id}>
        <th className="sticky">
          <button type="button" className="nm" onClick={() => setScope('employee', e.id)}>
            {e.name}
            {isLead ? ' ★' : ''}
          </button>
          <div className="sub">
            {podById.get(e.podId)?.name ?? ''} · {allocLabel}
          </div>
        </th>
        {days.map((d, idx) => {
          const k = prefix + d;
          return renderEmployeeCell({
            key: d,
            employeeId: e.id,
            date: d,
            status: app.roster[k],
            isLocked: Boolean(app.locked[k]),
            coverLabel: coverLabelByKey.get(k) ?? null,
            isWeekend: isWeekendByDay[idx] ?? false,
          });
        })}
      </tr>
    );
  };

  const topRows = (
    <RosterTopRows
      scope={scope}
      app={app}
      days={days}
      isWeekendByDay={isWeekendByDay}
      gapsByDay={gapsByDay}
      procs={procs}
      brandById={brandById}
      onCovClick={onCovClick}
    />
  );

  return (
    <>
      {dirty && (
        <div className="banner">
          Configuration changed since the last generation. Your manual edits are kept on regenerate.{' '}
          <button type="button" className="btn sm" onClick={() => generateRoster(true)}>
            Regenerate
          </button>
        </div>
      )}

      <div className="bar">
        <div className="seg" role="tablist" aria-label="Roster scope">
          {(['company', 'pod', 'brand', 'process', 'employee'] as RosterScope[]).map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={scope === s}
              className={scope === s ? 'on' : ''}
              onClick={() => setScope(s, null)}
            >
              {s[0]!.toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
        {scope !== 'company' && (
          <select
            aria-label="Scope target"
            value={activeSid ?? ''}
            onChange={(ev) => setScope(scope, ev.target.value)}
          >
            {scopeOptions.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        )}
        <span className="sp" />
        <GridLegend />
      </div>

      {scope === 'employee' && emps[0] && (
        <EmployeeSummaryCard
          employee={emps[0]}
          app={app}
          days={days}
          podName={podById.get(emps[0].podId)?.name ?? ''}
          procById={procById}
          brandById={brandById}
        />
      )}

      <RosterGrid
        days={days}
        holidays={app.holidays}
        topRows={topRows}
        onBodyClick={onGridBodyClick}
      >
        {scope === 'company'
          ? app.pods.map((pod) => (
              <Fragment key={pod.id}>
                <tr className="grp">
                  <td colSpan={days.length + 1}>
                    {pod.name} pod · lead{' '}
                    {(pod.leadId ? empById.get(pod.leadId)?.name : null) ?? '—'}
                  </td>
                </tr>
                {app.employees.filter((e) => e.podId === pod.id).map(renderEmpRow)}
              </Fragment>
            ))
          : emps.map(renderEmpRow)}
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
