import type { AppState, Fix, Issue } from '@/domain';
import type { ChangeOptions, ChangeResult } from './change';
import { resolveCoverage } from './coverage';
import { suggestFixes } from './suggest';
import { validate } from './validate';

function issueSignature(issue: Issue): string {
  return `${issue.id}|${JSON.stringify(issue.dates ?? [])}`;
}

function attachCoverageSuggestions(
  state: AppState,
  issues: readonly Issue[],
  affectedDates: readonly string[],
  seed: number,
): Issue[] {
  const affectedSet = new Set(affectedDates);
  return issues.map((issue) => {
    if (issue.category !== 'Coverage' || !issue.processId || !issue.dates?.length) {
      return issue;
    }
    const targetGap = issue.dates.find((g) => affectedSet.has(g.date)) ?? issue.dates[0];
    if (!targetGap) {
      return issue;
    }
    const suggestions: Fix[] = suggestFixes(state, issue.processId, targetGap.date, seed);
    return { ...issue, suggestions };
  });
}

/** Compare validation issues before and after a change, keeping date-level Coverage diffs. */
export function diffIssues(
  beforeIssues: readonly Issue[],
  afterIssues: readonly Issue[],
  nextState: AppState,
  affectedDates: readonly string[],
  seed: number,
): { newIssues: Issue[]; resolved: Issue[] } {
  const beforeNonCov = beforeIssues.filter((i) => i.category !== 'Coverage');
  const afterNonCov = afterIssues.filter((i) => i.category !== 'Coverage');
  const beforeSigs = new Set(beforeNonCov.map(issueSignature));
  const afterSigs = new Set(afterNonCov.map(issueSignature));

  const newIssues: Issue[] = afterNonCov.filter((i) => !beforeSigs.has(issueSignature(i)));
  const resolved: Issue[] = beforeNonCov.filter((i) => !afterSigs.has(issueSignature(i)));

  type GapMap = Map<
    string,
    { issue: Issue; dates: Map<string, { date: string; have: number; need: number }> }
  >;
  const toGapMap = (list: readonly Issue[]): GapMap => {
    const map: GapMap = new Map();
    for (const iss of list) {
      if (iss.category !== 'Coverage' || !iss.processId) continue;
      const dMap = new Map<string, { date: string; have: number; need: number }>();
      for (const g of iss.dates ?? []) {
        dMap.set(g.date, g);
      }
      map.set(iss.processId, { issue: iss, dates: dMap });
    }
    return map;
  };

  const beforeCov = toGapMap(beforeIssues);
  const afterCov = toGapMap(afterIssues);

  for (const [procId, afterEntry] of afterCov) {
    const prevDates = beforeCov.get(procId)?.dates;
    const added = Array.from(afterEntry.dates.values()).filter((g) => !prevDates?.has(g.date));
    if (added.length > 0) {
      newIssues.push({ ...afterEntry.issue, dates: added });
    }
  }
  for (const [procId, beforeEntry] of beforeCov) {
    const nextDates = afterCov.get(procId)?.dates;
    const fixed = Array.from(beforeEntry.dates.values()).filter((g) => !nextDates?.has(g.date));
    if (fixed.length > 0) {
      resolved.push({ ...beforeEntry.issue, dates: fixed });
    }
  }

  return {
    newIssues: attachCoverageSuggestions(nextState, newIssues, affectedDates, seed),
    resolved,
  };
}

/** Shared completion step: optionally auto-resolve affected dates, validate, and diff issues. */
export function finalizeChange(
  beforeIssues: readonly Issue[],
  updated: AppState,
  affectedDates: string[],
  options: ChangeOptions = {},
): ChangeResult {
  const seed = options.seed ?? 11;
  const next = options.autoResolve ? resolveCoverage(updated, affectedDates, true, seed) : updated;
  const afterIssues = validate(next);
  const { newIssues, resolved } = diffIssues(beforeIssues, afterIssues, next, affectedDates, seed);
  return { next, newIssues, resolved, affectedDates };
}
