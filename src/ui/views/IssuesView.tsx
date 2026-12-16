import { useState, type ReactNode } from 'react';
import type { Issue, Severity } from '@/domain';
import { formatShortDate } from '../helpers';
import { useRoster } from '@/ui/StoreContext';
import { FixPanel } from '../components/FixPanel';
import { Modal } from '../components/Modal';

const SEV_META: Record<Severity, { label: string; tag: string }> = {
  mandatory: { label: 'Mandatory', tag: 'er' },
  rule: { label: 'Rule', tag: 'wn' },
  preference: { label: 'Preference', tag: 'pf' },
  info: { label: 'Info', tag: '' },
};

interface IssuesViewProps {
  renderIssueExtra?: (issue: Issue) => ReactNode;
}

export function IssuesView({ renderIssueExtra }: IssuesViewProps) {
  const issues = useRoster((s) => s.issues);
  const filter = useRoster((s) => s.issueFilter);
  const setFilter = useRoster((s) => s.setIssueFilter);
  const autoFillGaps = useRoster((s) => s.autoFillGaps);
  const setView = useRoster((s) => s.setView);
  const setScope = useRoster((s) => s.setScope);

  const [fixTarget, setFixTarget] = useState<{ processId: string; date: string } | null>(null);

  const count = (sev: Severity) => issues.filter((i) => i.severity === sev).length;
  const visible = issues.filter((i) => filter === 'all' || i.severity === filter);

  const tabs: { key: 'all' | Severity; label: string }[] = [
    { key: 'all', label: `All ${issues.length}` },
    { key: 'mandatory', label: `Mandatory ${count('mandatory')}` },
    { key: 'rule', label: `Rules ${count('rule')}` },
    { key: 'preference', label: `Preferences ${count('preference')}` },
    { key: 'info', label: `Info ${count('info')}` },
  ];

  return (
    <>
      <div className="bar">
        <div className="seg" role="tablist" aria-label="Filter issues by severity">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={filter === t.key}
              className={filter === t.key ? 'on' : ''}
              onClick={() => setFilter(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <span className="sp" />
        <button type="button" className="btn" onClick={() => autoFillGaps()}>
          Auto-fill gaps with backups
        </button>
      </div>

      <p className="sub" style={{ marginTop: -4 }}>
        Mandatory constraints (client coverage, allocation, shift clashes) always outrank rules
        (weekly-off quota, consecutive days) and preferences (preferred off days).
      </p>

      {visible.length === 0 ? (
        <div className="empty">Nothing here.</div>
      ) : (
        visible.map((issue) => {
          const meta = SEV_META[issue.severity];
          return (
            <div key={issue.id} className={`is ${issue.severity}`}>
              <div className="ih">
                <span className={`tag ${meta.tag}`}>
                  {meta.label} · {issue.category}
                </span>
                <b>{issue.title}</b>
              </div>
              <div className="idt">{issue.detail}</div>
              {issue.dates && issue.dates.length > 0 && (
                <div>
                  {issue.dates.map((g) => (
                    <button
                      key={g.date}
                      type="button"
                      className="dchip"
                      onClick={() => {
                        if (issue.processId) {
                          setFixTarget({ processId: issue.processId, date: g.date });
                        }
                      }}
                    >
                      {formatShortDate(g.date)} · {g.have}/{g.need}
                    </button>
                  ))}
                  <div className="sub">Click a date to see resolutions.</div>
                </div>
              )}
              <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {issue.processId && (
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => {
                      setScope('process', issue.processId);
                      setView('roster');
                    }}
                  >
                    View process
                  </button>
                )}
                {issue.employeeId && (
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => {
                      setScope('employee', issue.employeeId);
                      setView('roster');
                    }}
                  >
                    View employee
                  </button>
                )}
                {renderIssueExtra?.(issue)}
              </div>
            </div>
          );
        })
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
