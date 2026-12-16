import { useState } from 'react';
import type { Pod } from '@/domain';
import { useRoster } from '@/ui/StoreContext';
import { Modal } from '../components/Modal';

export function PodsView() {
  const app = useRoster((s) => s.app);
  const savePod = useRoster((s) => s.savePod);
  const deletePod = useRoster((s) => s.deletePod);
  const setScope = useRoster((s) => s.setScope);
  const setView = useRoster((s) => s.setView);
  const showToast = useRoster((s) => s.showToast);

  const [editing, setEditing] = useState<Pod | 'new' | null>(null);
  const [name, setName] = useState('');
  const [leadId, setLeadId] = useState('');

  const empById = new Map(app.employees.map((e) => [e.id, e]));

  const openModal = (pod: Pod | 'new') => {
    setEditing(pod);
    setName(pod === 'new' ? '' : pod.name);
    setLeadId(pod === 'new' ? '' : (pod.leadId ?? ''));
  };

  return (
    <>
      <div className="bar">
        <span className="sub">{app.pods.length} pods</span>
        <span className="sp" />
        <button type="button" className="btn pri" onClick={() => openModal('new')}>
          Add pod
        </button>
      </div>

      <div className="cols">
        {app.pods.map((pod) => {
          const es = app.employees.filter((e) => e.podId === pod.id);
          const bs = app.brands.filter((b) => b.podId === pod.id);
          return (
            <div key={pod.id} className="card">
              <div className="fxh">
                <h3 style={{ margin: 0 }}>{pod.name}</h3>
                <span className="sp" />
                <button type="button" className="btn sm" onClick={() => openModal(pod)}>
                  Edit
                </button>
                <button
                  type="button"
                  className="btn sm ghost danger"
                  onClick={() => deletePod(pod.id)}
                >
                  Delete
                </button>
              </div>
              <div className="sub">
                Lead:{' '}
                <b style={{ color: 'var(--fg)' }}>
                  {(pod.leadId ? empById.get(pod.leadId)?.name : null) ?? 'Not set'}
                </b>{' '}
                · {es.length} employees · {bs.length} brands
              </div>
              <div style={{ marginTop: 8 }}>
                {bs.map((b) => (
                  <span key={b.id} className="chip">
                    {b.name}
                  </span>
                ))}
              </div>
              <button
                type="button"
                className="btn sm"
                style={{ marginTop: 10 }}
                onClick={() => {
                  setScope('pod', pod.id);
                  setView('roster');
                }}
              >
                Open pod roster
              </button>
            </div>
          );
        })}
      </div>

      {editing !== null && (
        <Modal
          title={editing === 'new' ? 'Add pod' : 'Edit pod'}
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
                  savePod(editing === 'new' ? null : editing.id, {
                    name: trimmed,
                    leadId: leadId || null,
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
            <label className="l" htmlFor="pod-name">
              Pod name
            </label>
            <input id="pod-name" value={name} onChange={(ev) => setName(ev.target.value)} />
          </div>
          <div className="f">
            <label className="l" htmlFor="pod-lead">
              Pod lead
            </label>
            <select id="pod-lead" value={leadId} onChange={(ev) => setLeadId(ev.target.value)}>
              <option value="">—</option>
              {(editing === 'new'
                ? app.employees
                : app.employees.filter((e) => e.podId === editing.id)
              ).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </div>
        </Modal>
      )}
    </>
  );
}
