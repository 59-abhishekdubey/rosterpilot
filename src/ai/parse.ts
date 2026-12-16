import { z } from 'zod';
import { StatusSchema, isValidIsoDate } from '@/domain';
import type { AppState, Issue, Operation } from '@/domain';
import { applyChange } from '@/engine';
import { createProxyAiClient, isAiEnabled, type AiClient } from './client';
import { buildChangeRequestPrompt, buildExplainIssuePrompt } from './prompts';

const IsoDateStringSchema = z
  .string()
  .refine(isValidIsoDate, { message: 'Expected valid ISO date YYYY-MM-DD' });

export const OperationSchema: z.ZodType<Operation> = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('SetStatus'),
    employeeId: z.string().min(1),
    date: IsoDateStringSchema,
    status: StatusSchema,
    lock: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('AddLeave'),
    employeeId: z.string().min(1),
    date: IsoDateStringSchema,
    type: z.enum(['L', 'CO']),
  }),
  z.object({
    kind: z.literal('RemoveLeave'),
    employeeId: z.string().min(1),
    date: IsoDateStringSchema,
  }),
  z.object({
    kind: z.literal('SetMinStaff'),
    processId: z.string().min(1),
    minStaff: z.number().int().min(0),
    date: IsoDateStringSchema.optional(),
    weekday: z.number().int().min(0).max(6).optional(),
  }),
  z.object({
    kind: z.literal('AssignCover'),
    employeeId: z.string().min(1),
    processId: z.string().min(1),
    date: IsoDateStringSchema,
  }),
  z.object({
    kind: z.literal('SwapOff'),
    employeeId: z.string().min(1),
    from: IsoDateStringSchema,
    to: IsoDateStringSchema,
  }),
]);

const OperationListSchema = z.array(OperationSchema).min(1);

export interface ChangePreview {
  next: AppState;
  newIssues: Issue[];
  resolved: Issue[];
  affectedDates: string[];
}

function unwrapJsonString(raw: string): unknown {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as unknown;
}

export function parseOperationsPayload(raw: unknown, state: AppState): Operation[] {
  const decoded = typeof raw === 'string' ? unwrapJsonString(raw) : raw;
  const candidate =
    decoded !== null &&
    typeof decoded === 'object' &&
    !Array.isArray(decoded) &&
    'operations' in decoded
      ? (decoded as { operations: unknown }).operations
      : decoded;

  const ops = OperationListSchema.parse(candidate);
  const empIds = new Set(state.employees.map((e) => e.id));
  const procIds = new Set(state.processes.map((p) => p.id));

  for (const op of ops) {
    if ('employeeId' in op && !empIds.has(op.employeeId)) {
      throw new Error(`Unknown employeeId "${op.employeeId}" in AI operation`);
    }
    if ('processId' in op && !procIds.has(op.processId)) {
      throw new Error(`Unknown processId "${op.processId}" in AI operation`);
    }
  }
  return ops;
}

export async function parseChangeRequest(
  text: string,
  state: AppState,
  client?: AiClient,
): Promise<Operation[]> {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('Enter a change request first');
  }
  if (!client && !isAiEnabled()) {
    throw new Error('AI assist is disabled');
  }
  const activeClient = client ?? createProxyAiClient();
  const raw = await activeClient.parseOperations(buildChangeRequestPrompt(trimmed, state));
  return parseOperationsPayload(raw, state);
}

export function previewChangeRequest(ops: readonly Operation[], state: AppState): ChangePreview {
  let current = state;
  const affected = new Set<string>();
  const allNew: Issue[] = [];
  const allResolved: Issue[] = [];

  for (const op of ops) {
    const res = applyChange(current, op);
    current = res.next;
    for (const d of res.affectedDates) affected.add(d);
    allNew.push(...res.newIssues);
    allResolved.push(...res.resolved);
  }

  return {
    next: current,
    newIssues: allNew,
    resolved: allResolved,
    affectedDates: Array.from(affected),
  };
}

export function normalizeTwoSentences(raw: string): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (!collapsed) {
    throw new Error('AI returned an empty issue explanation');
  }
  const matches = collapsed.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [collapsed];
  const two = matches
    .slice(0, 2)
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ');
  return /[.!?]$/.test(two) ? two : `${two}.`;
}

export async function explainIssue(issue: Issue, client?: AiClient): Promise<string> {
  if (!client && !isAiEnabled()) {
    throw new Error('AI assist is disabled');
  }
  const activeClient = client ?? createProxyAiClient();
  const raw = await activeClient.explainText(buildExplainIssuePrompt(issue));
  return normalizeTwoSentences(raw);
}
