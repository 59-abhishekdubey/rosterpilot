import { useState } from 'react';
import type { Brand, Process } from '@/domain';
import { calendarLabel, DOW_SHORT } from '../helpers';
import { useRoster } from '@/ui/StoreContext';
import { Modal } from '../components/Modal';
import { ProcessFormModal } from '../components/ProcessFormModal';

export function BrandsView() {
  const app = useRoster((s) => s.app);
  const saveBrand = useRoster((s) => s.saveBrand);
  const deleteBrand = useRoster((s) => s.deleteBrand);
  const saveProcess = useRoster((s) => s.saveProcess);
  const deleteProcess = useRoster((s) => s.deleteProcess);
  const showToast = useRoster((s) => s.showToast);

  const [brandModal, setBrandModal] = useState<Brand | 'new' | null>(null);
  const [bName, setBName] = useState('');
  const [bPod, setBPod] = useState(app.pods[0]?.id ?? '');
  const [delBrand, setDelBrand] = useState<Brand | null>(null);
  const [procModal, setProcModal] = useState<{ proc: Process | null; brandId: string } | null>(
    null,
  );
  const [delProc, setDelProc] = useState<Process | null>(null);

  const podById = new Map(app.pods.map((p) => [p.id, p]));
  const singleCount = app.brands.filter((b) => {
    const pids = new Set(app.processes.filter((p) => p.brandId === b.id).map((p) => p.id));
    const emps = app.employees.filter((e) => e.allocations.some((pid) => pids.has(pid)));
    return emps.length === 1;
  }).length;

  const openBrand = (b: Brand | 'new') => {
    setBrandModal(b);
    setBName(b === 'new' ? '' : b.name);
    setBPod(b === 'new' ? (app.pods[0]?.id ?? '') : b.podId);
  };

  return (
    <>
      <div className="bar">
        <span className="sub">
          {app.brands.length} brands · {singleCount} single-resource (
          {Math.round((singleCount / Math.max(1, app.brands.length)) * 100)}%) ·{' '}
          {app.processes.length} processes
        </span>
        <span className="sp" />
        <button type="button" className="btn pri" onClick={() => openBrand('new')}>
          Add brand
        </button>
      </div>

      {app.brands.map((b) => {
        const ps = app.processes.filter((p) => p.brandId === b.id);
        const empIds = new Set(
          app.employees
            .filter((e) => ps.some((p) => e.allocations.includes(p.id)))
            .map((e) => e.id),
        );
        return (
          <div key={b.id} className="card flush" style={{ marginBottom: 12 }}>
            <div className="fxh" style={{ padding: '12px 16px 0' }}>
              <h3 style={{ margin: 0 }}>{b.name}</h3>
              <span className="tag">{podById.get(b.podId)?.name ?? 'No pod'}</span>
              <span className={`tag ${empIds.size === 1 ? 'pf' : ''}`}>
                {empIds.size === 1 ? 'Dedicated resource' : `${empIds.size} employees`}
              </span>
              <span className="sp" />
              <button
                type="button"
                className="btn sm"
                onClick={() => setProcModal({ proc: null, brandId: b.id })}
              >
                Add process
              </button>
              <button type="button" className="btn sm ghost" onClick={() => openBrand(b)}>
                Edit
              </button>
              <button type="button" className="btn sm ghost danger" onClick={() => setDelBrand(b)}>
                Delete
              </button>
            </div>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Process</th>
                  <th>Operating calendar</th>
                  <th>Min staff</th>
                  <th>Shift</th>
                  <th>Assigned</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {ps.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="sub">
                      No processes yet.
                    </td>
                  </tr>
                ) : (
                  ps.map((p) => {
                    const ov = [
                      ...Object.entries(p.dayMin).map(([k, v]) => `${DOW_SHORT[Number(k)]}:${v}`),
                      ...Object.entries(p.dateMin).map(([k, v]) => `${k.slice(5)}:${v}`),
                    ];
                    const assigned = app.employees.filter((e) => e.allocations.includes(p.id));
                    return (
                      <tr key={p.id}>
                        <td>
                          <b>{p.name}</b>
                        </td>
                        <td>{calendarLabel(p)}</td>
                        <td>
                          {p.minStaff}
                          {ov.length > 0 && <div className="sub">{ov.join(', ')}</div>}
                        </td>
                        <td>{p.shift}</td>
                        <td>
                          {assigned.length === 0 ? (
                            <span className="tag er">none</span>
                          ) : (
                            assigned.map((e) => (
                              <span key={e.id} className="chip">
                                {e.name}
                              </span>
                            ))
                          )}
                        </td>
                        <td className="r">
                          <button
                            type="button"
                            className="btn sm"
                            onClick={() => setProcModal({ proc: p, brandId: b.id })}
                          >
                            Edit
                          </button>{' '}
                          <button
                            type="button"
                            className="btn sm ghost danger"
                            onClick={() => setDelProc(p)}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        );
      })}

      {brandModal !== null && (
        <Modal
          title={brandModal === 'new' ? 'Add brand' : 'Edit brand'}
          onClose={() => setBrandModal(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setBrandModal(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn pri"
                onClick={() => {
                  const trimmed = bName.trim();
                  if (!trimmed) {
                    showToast('Name required');
                    return;
                  }
                  saveBrand(brandModal === 'new' ? null : brandModal.id, {
                    name: trimmed,
                    podId: bPod,
                  });
                  setBrandModal(null);
                }}
              >
                Save
              </button>
            </>
          }
        >
          <div className="f">
            <label className="l" htmlFor="br-name">
              Brand name
            </label>
            <input id="br-name" value={bName} onChange={(ev) => setBName(ev.target.value)} />
          </div>
          <div className="f">
            <label className="l" htmlFor="br-pod">
              Pod
            </label>
            <select id="br-pod" value={bPod} onChange={(ev) => setBPod(ev.target.value)}>
              {app.pods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </Modal>
      )}

      {procModal !== null && (
        <ProcessFormModal
          key={`${procModal.brandId}-${procModal.proc?.id ?? 'new'}`}
          proc={procModal.proc}
          brandId={procModal.brandId}
          pods={app.pods}
          employees={app.employees}
          onSave={saveProcess}
          onClose={() => setProcModal(null)}
        />
      )}

      {delBrand && (
        <Modal
          title="Delete brand"
          onClose={() => setDelBrand(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setDelBrand(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn pri"
                onClick={() => {
                  deleteBrand(delBrand.id);
                  setDelBrand(null);
                }}
              >
                Delete
              </button>
            </>
          }
        >
          Delete <b>{delBrand.name}</b> and all its processes?
        </Modal>
      )}

      {delProc && (
        <Modal
          title="Delete process"
          onClose={() => setDelProc(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setDelProc(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn pri"
                onClick={() => {
                  deleteProcess(delProc.id);
                  setDelProc(null);
                }}
              >
                Delete
              </button>
            </>
          }
        >
          Delete process <b>{delProc.name}</b>?
        </Modal>
      )}
    </>
  );
}
