import type { AppState, Issue } from '@/domain';

export function buildChangeRequestPrompt(text: string, state: AppState): string {
  const brandById = new Map(state.brands.map((b) => [b.id, b.name]));
  const employees = state.employees.map((e) => ({
    id: e.id,
    name: e.name,
    podId: e.podId,
    allocations: e.allocations,
  }));
  const processes = state.processes.map((p) => ({
    id: p.id,
    brand: brandById.get(p.brandId) ?? p.brandId,
    name: p.name,
    shift: p.shift,
    minStaff: p.minStaff,
  }));

  return [
    'Convert this roster change request into strict JSON: { "operations": Operation[] }.',
    'Allowed Operation kinds:',
    '- { "kind": "SetStatus", "employeeId": string, "date": "YYYY-MM-DD", "status": "W"|"WO"|"PH"|"L"|"CO", "lock"?: boolean }',
    '- { "kind": "AddLeave", "employeeId": string, "date": "YYYY-MM-DD", "type": "L"|"CO" }',
    '- { "kind": "RemoveLeave", "employeeId": string, "date": "YYYY-MM-DD" }',
    '- { "kind": "SetMinStaff", "processId": string, "minStaff": number, "date"?: "YYYY-MM-DD", "weekday"?: 0..6 }',
    '- { "kind": "AssignCover", "employeeId": string, "processId": string, "date": "YYYY-MM-DD" }',
    '- { "kind": "SwapOff", "employeeId": string, "from": "YYYY-MM-DD", "to": "YYYY-MM-DD" }',
    `Month: ${state.month}`,
    `Employees: ${JSON.stringify(employees)}`,
    `Processes: ${JSON.stringify(processes)}`,
    `Request: ${text.trim()}`,
    'Respond with JSON only, no prose.',
  ].join('\n');
}

export function buildExplainIssuePrompt(issue: Issue): string {
  const gapDates = issue.dates?.map((d) => `${d.date} (${d.have}/${d.need})`).join(', ') ?? '';
  return [
    'Explain this roster validation issue clearly in exactly 2 plain-language sentences for an Ops Manager.',
    'Remember mandatory coverage outranks rules (weekly-off quota/streaks) and preferences.',
    `Severity: ${issue.severity}`,
    `Category: ${issue.category}`,
    `Title: ${issue.title}`,
    `Detail: ${issue.detail}`,
    gapDates ? `Gap dates: ${gapDates}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
