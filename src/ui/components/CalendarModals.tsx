import { useState } from 'react';
import type { Employee, Holiday, Leave } from '@/domain';
import { Modal } from './Modal';

export interface HolidayFormModalProps {
  target: Holiday | 'new';
  defaultMonth: string;
  onClose: () => void;
  onSave: (oldDate: string | null, date: string, name: string) => void;
  onError: (msg: string) => void;
}

/** Add or edit a public holiday modal form. */
export function HolidayFormModal({
  target,
  defaultMonth,
  onClose,
  onSave,
  onError,
}: HolidayFormModalProps) {
  const [date, setDate] = useState(target === 'new' ? `${defaultMonth}-15` : target.date);
  const [name, setName] = useState(target === 'new' ? '' : target.name);

  return (
    <Modal
      title={target === 'new' ? 'Add public holiday' : 'Edit public holiday'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn pri"
            onClick={() => {
              if (!date) {
                onError('Pick a date');
                return;
              }
              onSave(target === 'new' ? null : target.date, date, name.trim() || 'Holiday');
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <div className="f">
        <label className="l" htmlFor="hol-d">
          Date
        </label>
        <input id="hol-d" type="date" value={date} onChange={(ev) => setDate(ev.target.value)} />
      </div>
      <div className="f">
        <label className="l" htmlFor="hol-n">
          Name
        </label>
        <input id="hol-n" value={name} onChange={(ev) => setName(ev.target.value)} />
      </div>
    </Modal>
  );
}

export interface LeaveFormModalProps {
  target: Leave | 'new';
  defaultMonth: string;
  employees: readonly Employee[];
  onClose: () => void;
  onAdd: (employeeId: string, from: string, to: string, type: 'L' | 'CO') => void;
  onEdit: (
    oldEmployeeId: string,
    oldDate: string,
    employeeId: string,
    date: string,
    type: 'L' | 'CO',
  ) => void;
  onError: (msg: string) => void;
}

/** Add or edit a leave/comp-off modal form. */
export function LeaveFormModal({
  target,
  defaultMonth,
  employees,
  onClose,
  onAdd,
  onEdit,
  onError,
}: LeaveFormModalProps) {
  const [empId, setEmpId] = useState(
    target === 'new' ? (employees[0]?.id ?? '') : target.employeeId,
  );
  const [from, setFrom] = useState(target === 'new' ? `${defaultMonth}-10` : target.date);
  const [to, setTo] = useState(target === 'new' ? `${defaultMonth}-10` : target.date);
  const [type, setType] = useState<'L' | 'CO'>(target === 'new' ? 'L' : target.type);

  return (
    <Modal
      title={target === 'new' ? 'Add leave / comp-off' : 'Edit leave / comp-off'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn pri"
            onClick={() => {
              if (!from) {
                onError(target === 'new' ? 'Pick dates' : 'Pick a date');
                return;
              }
              const targetEmp = empId || (employees[0]?.id ?? '');
              if (!targetEmp) {
                onError('Select an employee');
                return;
              }
              if (target === 'new') {
                onAdd(targetEmp, from, to || from, type);
              } else {
                onEdit(target.employeeId, target.date, targetEmp, from, type);
              }
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <div className="f">
        <label className="l" htmlFor="lv-emp">
          Employee
        </label>
        <select id="lv-emp" value={empId} onChange={(ev) => setEmpId(ev.target.value)}>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
      </div>
      <div className={target === 'new' ? 'row2' : undefined}>
        <div className="f">
          <label className="l" htmlFor="lv-from">
            {target === 'new' ? 'From' : 'Date'}
          </label>
          <input
            id="lv-from"
            type="date"
            value={from}
            onChange={(ev) => setFrom(ev.target.value)}
          />
        </div>
        {target === 'new' && (
          <div className="f">
            <label className="l" htmlFor="lv-to">
              To
            </label>
            <input id="lv-to" type="date" value={to} onChange={(ev) => setTo(ev.target.value)} />
          </div>
        )}
      </div>
      <div className="f">
        <label className="l" htmlFor="lv-type">
          Type
        </label>
        <select id="lv-type" value={type} onChange={(ev) => setType(ev.target.value as 'L' | 'CO')}>
          <option value="L">Leave</option>
          <option value="CO">Comp-off</option>
        </select>
      </div>
    </Modal>
  );
}
