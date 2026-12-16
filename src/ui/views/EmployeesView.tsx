import { useState } from 'react';
import type { Employee } from '@/domain';
import { DOW_SHORT } from '../helpers';
import { useRoster } from '@/ui/StoreContext';
import { Modal } from '../components/Modal';

export function EmployeesView() {
  const app = useRoster((s) => s.app);
  const query = useRoster((s) => s.searchQuery);
  const setQuery = useRoster((s) => s.setSearchQuery);
  const setScope = useRoster((s) => s.setScope);
  const setView = useRoster((s) => s.setView);
  const saveEmployee = useRoster((s) => s.saveEmployee);
  const deleteEmployee = useRoster((s) => s.deleteEmployee);
  const showToast = useRoster((s) => s.showToast);

  const [editing, setEditing] = useState<Employee | 'new' | null>(null);
  const [name, setName] = useState('');
  const [podId, setPodId] = useState(app.pods[0]?.id ?? '');
  const [weeklyOffs, setWeeklyOffs] = useState(1);
  const [prefOff, setPrefOff] = useState<number[]>([]);
  const [allocations, setAllocations] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<Employee | null>(null);

  const podById = new Map(app.pods.map((p) => [p.id, p]));
  const procById = new Map(app.processes.map((p) => [p.id, p]));
  const brandById = new Map(app.brands.map((b) => [b.id, b]));

  const q = query.toLowerCase();
  const visible = app.employees.filter(
    (e) =>
      !q ||
      e.name.toLowerCase().includes(q) ||
      (podById.get(e.podId)?.name.toLowerCase().includes(q) ?? false),
  );

  const openModal = (emp: Employee | 'new') => {
    setEditing(emp);
    if (emp === 'new') {
      setName('');
      setPodId(app.pods[0]?.id ?? '');
      setWeeklyOffs(1);
      setPrefOff([]);
      setAllocations([]);
    } else {
      setName(emp.name);
      setPodId(emp.podId);
      setWeeklyOffs(emp.weeklyOffs);
      setPrefOff(emp.preferredOffDays);
      setAllocations(emp.allocations);
    }
  };

  const toggleArr = <T,>(arr: T[], val: T): T[] =>
    arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val];

  return (
    <>
      <div className="bar">
        <input
          placeholder="Search name or pod…"
          aria-label="Search employees"
          value={query}
          onChange={(ev) => setQuery(ev.target.value)}
        />
        <span className="sub">{app.employees.length} employees</span>
        <span className="sp" />
        <button type="button" className="btn pri" onClick={() => openModal('new')}>
          Add employee
        </button>
      </div>

      <div className="card flush">
        <table className="tbl">
          <thead>
            <tr>
              <th>Employee</th>
              <th>Pod</th>
              <th>Allocation</th>
              <th>Weekly off</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {visible.map((e) => {
              const pod = podById.get(e.podId);
              const grouped = new Map<string, string[]>();
              for (const pid of e.allocations) {
                const p = procById.get(pid);
                if (!p) continue;
                const list = grouped.get(p.brandId) ?? [];
                list.push(p.name);
                grouped.set(p.brandId, list);
              }
              return (
                <tr key={e.id}>
                  <td>
                    <b>{e.name}</b>
                    {pod?.leadId === e.id && (
                      <>
                        {' '}
                        <span className="tag">Lead</span>
                      </>
                    )}
                  </td>
                  <td>{pod?.name ?? '—'}</td>
                  <td>
                    {grouped.size === 0 ? (
                      <span className="sub">—</span>
                    ) : (
                      Array.from(grouped.entries()).map(([bid, pNames]) => (
                        <span key={bid} className="chip">
                          {brandById.get(bid)?.name ?? bid}: {pNames.join(', ')}
                        </span>
                      ))
                    )}
                  </td>
                  <td>
                    {e.weeklyOffs}/wk
                    {e.preferredOffDays.length > 0 && (
                      <div className="sub">
                        prefers {e.preferredOffDays.map((i) => DOW_SHORT[i]).join(', ')}
                      </div>
                    )}
                  </td>
                  <td className="r">
                    <button
                      type="button"
                      className="btn sm ghost"
                      onClick={() => {
                        setScope('employee', e.id);
                        setView('roster');
                      }}
                    >
                      Roster
                    </button>{' '}
                    <button type="button" className="btn sm" onClick={() => openModal(e)}>
                      Edit
                    </button>{' '}
                    <button
                      type="button"
                      className="btn sm ghost danger"
                      onClick={() => setConfirmDelete(e)}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editing !== null && (
        <Modal
          title={editing === 'new' ? 'Add employee' : 'Edit employee'}
          wide
          onClose={() => setEditing(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn pri"
                onClick={() => {
                  const trimmed = name.trim();
                  if (!trimmed) {
                    showToast('Name required');
                    return;
                  }
                  saveEmployee(editing === 'new' ? null : editing.id, {
                    name: trimmed,
                    podId,
                    weeklyOffs: Math.max(0, Math.min(3, weeklyOffs)),
                    preferredOffDays: prefOff,
                    allocations,
                  });
                  setEditing(null);
                }}
              >
                Save
              </button>
            </>
          }
        >
          <div className="f">
            <label className="l" htmlFor="emp-name">
              Name
            </label>
            <input id="emp-name" value={name} onChange={(ev) => setName(ev.target.value)} />
          </div>
          <div className="row2">
            <div className="f">
              <label className="l" htmlFor="emp-pod">
                Pod
              </label>
              <select id="emp-pod" value={podId} onChange={(ev) => setPodId(ev.target.value)}>
                {app.pods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="f">
              <label className="l" htmlFor="emp-wo">
                Weekly offs per week
              </label>
              <input
                id="emp-wo"
                type="number"
                min={0}
                max={3}
                value={weeklyOffs}
                onChange={(ev) => setWeeklyOffs(Number(ev.target.value) || 0)}
              />
            </div>
          </div>
          <div className="f">
            <label className="l">Preferred weekly-off days (soft)</label>
            <div>
              {DOW_SHORT.map((label, idx) => (
                <label key={label} className="chk">
                  <input
                    type="checkbox"
                    checked={prefOff.includes(idx)}
                    onChange={() => setPrefOff(toggleArr(prefOff, idx))}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>
          <div className="f">
            <label className="l">Brand / process allocation</label>
            <div>
              {app.brands.map((b) => (
                <div key={b.id} className="bg">
                  <div className="bgt">{b.name}</div>
                  {app.processes
                    .filter((p) => p.brandId === b.id)
                    .map((p) => (
                      <label key={p.id} className="chk">
                        <input
                          type="checkbox"
                          checked={allocations.includes(p.id)}
                          onChange={() => setAllocations(toggleArr(allocations, p.id))}
                        />
                        {p.name}
                      </label>
                    ))}
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {confirmDelete && (
        <Modal
          title="Remove employee"
          onClose={() => setConfirmDelete(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setConfirmDelete(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn pri"
                onClick={() => {
                  deleteEmployee(confirmDelete.id);
                  setConfirmDelete(null);
                }}
              >
                Remove
              </button>
            </>
          }
        >
          Remove <b>{confirmDelete.name}</b> and clear their covers and leaves?
        </Modal>
      )}
    </>
  );
}
