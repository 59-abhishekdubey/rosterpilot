import { useState } from 'react';
import type { Issue, Operation } from '@/domain';
import {
  explainIssue,
  parseChangeRequest,
  previewChangeRequest,
  type AiClient,
  type ChangePreview,
} from '@/ai';
import { formatShortDate } from '../helpers';
import { useRoster } from '@/ui/StoreContext';

interface AiChangeCardProps {
  client?: AiClient;
}

function describeOp(op: Operation): string {
  switch (op.kind) {
    case 'SetStatus':
      return `${op.employeeId} on ${op.date} -> ${op.status}`;
    case 'AddLeave':
      return `Add ${op.type} leave for ${op.employeeId} on ${op.date}`;
    case 'RemoveLeave':
      return `Remove leave for ${op.employeeId} on ${op.date}`;
    case 'SetMinStaff':
      return `Set ${op.processId} min staff = ${op.minStaff}${op.date ? ` on ${op.date}` : ''}`;
    case 'AssignCover':
      return `Assign ${op.employeeId} to cover ${op.processId} on ${op.date}`;
    case 'SwapOff':
      return `Swap weekly off for ${op.employeeId}: ${op.from} -> ${op.to}`;
  }
}

export function AiChangeCard({ client }: AiChangeCardProps) {
  const app = useRoster((s) => s.app);
  const applyOps = useRoster((s) => s.applyOps);
  const showToast = useRoster((s) => s.showToast);

  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ops, setOps] = useState<Operation[] | null>(null);
  const [preview, setPreview] = useState<ChangePreview | null>(null);

  const onPreview = async () => {
    setError(null);
    setBusy(true);
    try {
      const parsed = await parseChangeRequest(text, app, client);
      const nextPreview = previewChangeRequest(parsed, app);
      setOps(parsed);
      setPreview(nextPreview);
    } catch (err) {
      setOps(null);
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Failed to parse request');
    } finally {
      setBusy(false);
    }
  };

  const onConfirmApply = () => {
    if (!ops || ops.length === 0) return;
    const res = applyOps(ops, `AI change: ${text.trim()}`);
    const gapCount = res.newIssues.filter((i) => i.category === 'Coverage').length;
    showToast(
      gapCount > 0
        ? `AI change applied · ${gapCount} coverage gap${gapCount > 1 ? 's' : ''}`
        : 'AI change applied',
    );
    setText('');
    setOps(null);
    setPreview(null);
  };

  return (
    <div className="card">
      <h3>AI change assistant</h3>
      <p className="sub">
        Describe a schedule change in plain English. Changes are always previewed against engine
        rules and only applied after you confirm.
      </p>
      <div className="f" style={{ marginTop: 10 }}>
        <textarea
          aria-label="Natural-language change request"
          placeholder="e.g., Rahul Desai is on leave on 2027-01-13"
          value={text}
          onChange={(ev) => {
            setText(ev.target.value);
            if (ops || preview) {
              setOps(null);
              setPreview(null);
            }
          }}
        />
      </div>
      <div className="bar" style={{ marginBottom: 0 }}>
        <button
          type="button"
          className="btn pri"
          disabled={busy || !text.trim()}
          onClick={onPreview}
        >
          {busy ? 'Parsing…' : 'Preview AI change'}
        </button>
        {preview && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              setOps(null);
              setPreview(null);
            }}
          >
            Discard preview
          </button>
        )}
      </div>

      {error && (
        <div className="is mandatory" style={{ marginTop: 10 }}>
          <b>Could not parse change request:</b> {error}
        </div>
      )}

      {ops && preview && (
        <div className="imp" style={{ marginTop: 12 }}>
          <div className="iph">
            <b>
              Preview ({ops.length} operation{ops.length > 1 ? 's' : ''})
            </b>
            <span className="sp" />
            <button type="button" className="btn pri sm" onClick={onConfirmApply}>
              Confirm &amp; apply
            </button>
          </div>
          <ul style={{ margin: '6px 0 8px 18px', padding: 0 }}>
            {ops.map((op, i) => (
              <li key={`${op.kind}-${i}`}>{describeOp(op)}</li>
            ))}
          </ul>
          <div className="sub">
            Affected dates: {preview.affectedDates.map(formatShortDate).join(', ') || 'None'} ·{' '}
            {preview.newIssues.length} new issue{preview.newIssues.length === 1 ? '' : 's'} ·{' '}
            {preview.resolved.length} resolved
          </div>
        </div>
      )}
    </div>
  );
}

interface AiIssueExplainProps {
  issue: Issue;
  client?: AiClient;
}

export function AiIssueExplain({ issue, client }: AiIssueExplainProps) {
  const [explanation, setExplanation] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onExplain = async () => {
    setBusy(true);
    setError(null);
    try {
      const text = await explainIssue(issue, client);
      setExplanation(text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to explain issue');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ marginTop: 8 }}>
      <button type="button" className="btn sm" disabled={busy} onClick={onExplain}>
        {busy ? 'Explaining…' : 'Explain with AI'}
      </button>
      {error && (
        <div className="sub" style={{ color: 'var(--red)', marginTop: 4 }}>
          {error}
        </div>
      )}
      {explanation && (
        <div className="sub" style={{ marginTop: 6, color: 'var(--fg)' }}>
          {explanation}
        </div>
      )}
    </div>
  );
}
