import { useState } from 'react';
import type { Employee, Pod, Process, Shift } from '@/domain';
import { DOW_SHORT } from '../helpers';
import type { ProcessInput } from '../crud';
import { Modal } from './Modal';

const ALL7 = [0, 1, 2, 3, 4, 5, 6];
const PRESETS: Record<string, { days: number[]; phOff: boolean }> = {
  '365': { days: ALL7, phOff: false },
  daily: { days: ALL7, phOff: true },
  sunoff: { days: [1, 2, 3, 4, 5, 6], phOff: true },
};

interface ProcessFormModalProps {
  proc: Process | null;
  brandId: string;
  pods: readonly Pod[];
  employees: readonly Employee[];
  onSave: (id: string | null, input: ProcessInput) => void;
  onClose: () => void;
}

export function ProcessFormModal({
  proc,
  brandId,
  pods,
  employees,
  onSave,
  onClose,
}: ProcessFormModalProps) {
  const [name, setName] = useState(proc?.name ?? 'CS');
  const [shift, setShift] = useState<Shift>(proc?.shift ?? 'Day');
  const [days, setDays] = useState<number[]>(proc?.calendar.days ?? ALL7);
  const [phOff, setPhOff] = useState(proc?.calendar.phOff ?? true);
  const [minStaff, setMinStaff] = useState(proc?.minStaff ?? 1);
  const [dayMinMap, setDayMinMap] = useState<Record<number, string>>(() => {
    const init: Record<number, string> = {};
    for (const i of ALL7) {
      const v = proc?.dayMin[i];
      init[i] = v !== undefined ? String(v) : '';
    }
    return init;
  });
  const [dateMinText, setDateMinText] = useState(() =>
    Object.entries(proc?.dateMin ?? {})
      .map(([k, v]) => `${k}:${v}`)
      .join(', '),
  );
  const [empIds, setEmpIds] = useState<string[]>(() =>
    proc ? employees.filter((e) => e.allocations.includes(proc.id)).map((e) => e.id) : [],
  );

  const presetVal =
    days.length === 7
      ? phOff
        ? 'daily'
        : '365'
      : days.length === 6 && !days.includes(0) && phOff
        ? 'sunoff'
        : 'custom';

  const handleSave = () => {
    const dayMin: Record<number, number> = {};
    for (const i of ALL7) {
      const raw = dayMinMap[i]?.trim();
      if (raw) dayMin[i] = Math.max(0, Number(raw) || 0);
    }
    const dateMin: Record<string, number> = {};
    for (const tok of dateMinText.split(/[\s,]+/).filter(Boolean)) {
      const [d, v] = tok.split(':');
      if (d && /^\d{4}-\d\d-\d\d$/.test(d) && v !== undefined && v !== '') {
        dateMin[d] = Math.max(0, Number(v) || 0);
      }
    }
    onSave(proc?.id ?? null, {
      brandId,
      name: name.trim() || 'CS',
      calendar: { days, phOff },
      minStaff: Math.max(0, minStaff),
      dayMin,
      dateMin,
      shift,
      employeeIds: empIds,
    });
    onClose();
  };

  return (
    <Modal
      title={proc ? 'Edit process' : 'Add process'}
      wide
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn pri" onClick={handleSave}>
            Save
          </button>
        </>
      }
    >
      <div className="row2">
        <div className="f">
          <label className="l" htmlFor="pr-name">
            Process
          </label>
          <input
            id="pr-name"
            list="proc-names"
            value={name}
            onChange={(ev) => setName(ev.target.value)}
          />
          <datalist id="proc-names">
            <option value="CS" />
            <option value="ACC" />
            <option value="NDR" />
            <option value="Retention" />
          </datalist>
        </div>
        <div className="f">
          <label className="l" htmlFor="pr-shift">
            Shift
          </label>
          <select id="pr-shift" value={shift} onChange={(ev) => setShift(ev.target.value as Shift)}>
            <option value="Day">Day</option>
            <option value="Evening">Evening</option>
            <option value="Night">Night</option>
          </select>
        </div>
      </div>
      <div className="f">
        <label className="l" htmlFor="pr-preset">
          Operating calendar
        </label>
        <select
          id="pr-preset"
          value={presetVal}
          onChange={(ev) => {
            const pr = PRESETS[ev.target.value];
            if (pr) {
              setDays(pr.days);
              setPhOff(pr.phOff);
            }
          }}
        >
          <option value="365">365 days (incl. Sundays &amp; holidays)</option>
          <option value="daily">Daily, public holidays off</option>
          <option value="sunoff">Sundays &amp; public holidays off</option>
          <option value="custom">Custom</option>
        </select>
        <div style={{ marginTop: 6 }}>
          {DOW_SHORT.map((label, idx) => (
            <label key={label} className="chk">
              <input
                type="checkbox"
                checked={days.includes(idx)}
                onChange={() =>
                  setDays((prev) =>
                    prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx].sort(),
                  )
                }
              />
              {label}
            </label>
          ))}
          <label className="chk">
            <input type="checkbox" checked={phOff} onChange={(ev) => setPhOff(ev.target.checked)} />
            Public holidays off
          </label>
        </div>
      </div>
      <div className="row2">
        <div className="f">
          <label className="l" htmlFor="pr-min">
            Minimum staff (default)
          </label>
          <input
            id="pr-min"
            type="number"
            min={0}
            value={minStaff}
            onChange={(ev) => setMinStaff(Number(ev.target.value) || 0)}
          />
        </div>
      </div>
      <div className="f">
        <label className="l">Weekday override (blank = default)</label>
        <div className="row7">
          {DOW_SHORT.map((label, idx) => (
            <div key={label}>
              <div className="sub" style={{ textAlign: 'center' }}>
                {label}
              </div>
              <input
                aria-label={`${label} min`}
                type="number"
                min={0}
                value={dayMinMap[idx] ?? ''}
                onChange={(ev) => setDayMinMap((prev) => ({ ...prev, [idx]: ev.target.value }))}
              />
            </div>
          ))}
        </div>
      </div>
      <div className="f">
        <label className="l" htmlFor="pr-dmd">
          Specific dates (YYYY-MM-DD:min, comma-separated)
        </label>
        <textarea
          id="pr-dmd"
          placeholder="2027-01-14:2, 2027-01-31:3"
          value={dateMinText}
          onChange={(ev) => setDateMinText(ev.target.value)}
        />
      </div>
      <div className="f">
        <label className="l">Resource allocation</label>
        <div>
          {pods.map((pd) => (
            <div key={pd.id} className="bg">
              <div className="bgt">{pd.name}</div>
              {employees
                .filter((e) => e.podId === pd.id)
                .map((e) => (
                  <label key={e.id} className="chk">
                    <input
                      type="checkbox"
                      checked={empIds.includes(e.id)}
                      onChange={() =>
                        setEmpIds((prev) =>
                          prev.includes(e.id) ? prev.filter((x) => x !== e.id) : [...prev, e.id],
                        )
                      }
                    />
                    {e.name}
                  </label>
                ))}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
