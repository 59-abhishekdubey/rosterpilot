import { z } from 'zod';
import { isValidIsoDate, parseCellKey } from './dates';
import type { AppState, Fix, Issue } from './types';

const isoMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM month');
const isoDateSchema = z.string().refine(isValidIsoDate, 'Expected valid YYYY-MM-DD date');
const cellKeySchema = z.string().refine((k) => {
  try {
    parseCellKey(k);
    return true;
  } catch {
    return false;
  }
}, 'Expected "<employeeId>|<YYYY-MM-DD>" cell key');
const weekdaySchema = z.number().int().min(0).max(6);

export const StatusSchema = z.enum(['W', 'WO', 'PH', 'L', 'CO']);
export const ShiftSchema = z.enum(['Day', 'Evening', 'Night']);
export const SeveritySchema = z.enum(['mandatory', 'rule', 'preference', 'info']);

export const FixSchema: z.ZodType<Fix> = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('cover'),
    employeeId: z.string().min(1),
    processId: z.string().min(1),
    date: isoDateSchema,
  }),
  z.object({
    kind: z.literal('swapOff'),
    employeeId: z.string().min(1),
    from: isoDateSchema,
    to: isoDateSchema,
  }),
  z.object({
    kind: z.literal('manual'),
    hint: z.string().min(1),
  }),
]);

export const IssueSchema: z.ZodType<Issue> = z.object({
  id: z.string().min(1),
  severity: SeveritySchema,
  category: z.string().min(1),
  title: z.string().min(1),
  detail: z.string().min(1),
  processId: z.string().min(1).optional(),
  employeeId: z.string().min(1).optional(),
  dates: z
    .array(
      z.object({
        date: isoDateSchema,
        have: z.number().int().min(0),
        need: z.number().int().min(0),
      }),
    )
    .optional(),
  suggestions: z.array(FixSchema).optional(),
});

// Prototype JSON uses shortened field aliases (lead, pod, cal, prefOff, assign, e/d/p/auto, crossPod).
// Accept both canonical and prototype shapes and normalize into canonical AppState.
const podInputSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    leadId: z.string().min(1).nullable().optional(),
    lead: z.string().min(1).nullable().optional(),
  })
  .transform((p) => ({
    id: p.id,
    name: p.name,
    leadId: p.leadId !== undefined ? p.leadId : (p.lead ?? null),
  }));

const brandInputSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    podId: z.string().min(1).optional(),
    pod: z.string().min(1).optional(),
  })
  .refine((b) => Boolean(b.podId ?? b.pod), { message: 'Brand requires podId or pod' })
  .transform((b) => ({
    id: b.id,
    name: b.name,
    podId: (b.podId ?? b.pod) as string,
  }));

const calendarSchema = z.object({
  days: z.array(weekdaySchema),
  phOff: z.boolean(),
});

const dayMinSchema = z
  .record(z.string().regex(/^[0-6]$/), z.number().int().min(0))
  .transform((rec) => {
    const out: Record<number, number> = {};
    for (const [k, v] of Object.entries(rec)) {
      out[Number(k)] = v;
    }
    return out;
  });

const processInputSchema = z
  .object({
    id: z.string().min(1),
    brandId: z.string().min(1),
    name: z.string().min(1),
    calendar: calendarSchema.optional(),
    cal: calendarSchema.optional(),
    minStaff: z.number().int().min(0),
    dayMin: dayMinSchema.default({}),
    dateMin: z.record(isoDateSchema, z.number().int().min(0)).default({}),
    shift: ShiftSchema,
  })
  .refine((p) => Boolean(p.calendar ?? p.cal), { message: 'Process requires calendar or cal' })
  .transform((p) => ({
    id: p.id,
    brandId: p.brandId,
    name: p.name,
    calendar: (p.calendar ?? p.cal)!,
    minStaff: p.minStaff,
    dayMin: p.dayMin,
    dateMin: p.dateMin,
    shift: p.shift,
  }));

const employeeInputSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    podId: z.string().min(1).optional(),
    pod: z.string().min(1).optional(),
    weeklyOffs: z.number().int().min(0).max(3),
    preferredOffDays: z.array(weekdaySchema).optional(),
    prefOff: z.array(weekdaySchema).optional(),
    allocations: z.array(z.string().min(1)).optional(),
    assign: z.array(z.string().min(1)).optional(),
  })
  .refine((e) => Boolean(e.podId ?? e.pod), { message: 'Employee requires podId or pod' })
  .transform((e) => ({
    id: e.id,
    name: e.name,
    podId: (e.podId ?? e.pod) as string,
    weeklyOffs: e.weeklyOffs,
    preferredOffDays: e.preferredOffDays ?? e.prefOff ?? [],
    allocations: e.allocations ?? e.assign ?? [],
  }));

const holidaySchema = z.object({
  date: isoDateSchema,
  name: z.string().min(1),
});

const leaveInputSchema = z
  .object({
    employeeId: z.string().min(1).optional(),
    e: z.string().min(1).optional(),
    date: isoDateSchema.optional(),
    d: isoDateSchema.optional(),
    type: z.enum(['L', 'CO']),
  })
  .refine((l) => Boolean((l.employeeId ?? l.e) && (l.date ?? l.d)), {
    message: 'Leave requires employeeId/e and date/d',
  })
  .transform((l) => ({
    employeeId: (l.employeeId ?? l.e) as string,
    date: (l.date ?? l.d) as string,
    type: l.type,
  }));

const coverInputSchema = z
  .object({
    employeeId: z.string().min(1).optional(),
    e: z.string().min(1).optional(),
    date: isoDateSchema.optional(),
    d: isoDateSchema.optional(),
    processId: z.string().min(1).optional(),
    p: z.string().min(1).optional(),
    origin: z.enum(['auto', 'manual']).optional(),
    auto: z.boolean().optional(),
  })
  .refine((c) => Boolean((c.employeeId ?? c.e) && (c.date ?? c.d) && (c.processId ?? c.p)), {
    message: 'CoverAssignment requires employeeId/e, date/d, processId/p',
  })
  .transform((c) => ({
    employeeId: (c.employeeId ?? c.e) as string,
    date: (c.date ?? c.d) as string,
    processId: (c.processId ?? c.p) as string,
    origin: c.origin ?? (c.auto === false ? ('manual' as const) : ('auto' as const)),
  }));

const settingsInputSchema = z
  .object({
    maxLoad: z.number().int().min(1),
    maxConsecutive: z.number().int().min(1),
    allowCrossPod: z.boolean().optional(),
    crossPod: z.boolean().optional(),
  })
  .refine((s) => (s.allowCrossPod ?? s.crossPod) !== undefined, {
    message: 'Settings requires allowCrossPod or crossPod',
  })
  .transform((s) => ({
    maxLoad: s.maxLoad,
    maxConsecutive: s.maxConsecutive,
    allowCrossPod: (s.allowCrossPod ?? s.crossPod) as boolean,
  }));

export const AppStateSchema: z.ZodType<AppState, z.ZodTypeDef, unknown> = z
  .object({
    schemaVersion: z.literal(1).default(1),
    month: isoMonthSchema,
    pods: z.array(podInputSchema),
    brands: z.array(brandInputSchema),
    processes: z.array(processInputSchema),
    employees: z.array(employeeInputSchema),
    holidays: z.array(holidaySchema),
    leaves: z.array(leaveInputSchema),
    roster: z.record(cellKeySchema, StatusSchema).default(() => ({})),
    locked: z.record(cellKeySchema, z.literal(true)).default(() => ({})),
    covers: z.array(coverInputSchema).default(() => []),
    carryOverStreaks: z.record(z.string().min(1), z.number().int().min(0)).optional(),
    settings: settingsInputSchema,
    status: z.enum(['Draft', 'Published']).default('Draft'),
    publishOverrideConfirmed: z.boolean().optional(),
  })
  .transform((s) => ({
    schemaVersion: 1 as const,
    month: s.month,
    pods: s.pods,
    brands: s.brands,
    processes: s.processes,
    employees: s.employees,
    holidays: s.holidays,
    leaves: s.leaves,
    roster: s.roster,
    locked: s.locked,
    covers: s.covers,
    ...(s.carryOverStreaks !== undefined ? { carryOverStreaks: s.carryOverStreaks } : {}),
    settings: s.settings,
    status: s.status,
    ...(s.publishOverrideConfirmed !== undefined
      ? { publishOverrideConfirmed: s.publishOverrideConfirmed }
      : {}),
  }));

/** Parse and normalize untrusted JSON into a validated canonical AppState. */
export function parseAppState(raw: unknown): AppState {
  return AppStateSchema.parse(raw);
}
