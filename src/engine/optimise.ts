import { cellKey, daysOf, dowOf, mondayIndex, monthSeed, mulberry32, weeksOf } from '@/domain';
import type { AppState, CoverAssignment } from '@/domain';
import { employeeHasWork, indexProcesses } from './base';
import { findBackupCandidates, resolveCoverage } from './coverage';
import { computeFairnessReport, mandatoryPenalty, scoreRoster } from './fairness';
import {
  buildChainedStreakFix,
  buildForwardStreakFix,
  canUseAsOffSource,
  canUseAsOffTarget,
  employeeLocalCost,
  manualCoverDatesFor,
} from './streakRepair';
import { validate } from './validate';

/**
 * Run bounded seeded local search (same-week weekly-off swaps + auto-cover rebalancing)
 * to reduce rule and preference violations without worsening mandatory deficits or touching locked/leave cells.
 */
export function optimise(state: AppState, seed = 11, maxEvaluations = 60): AppState {
  const days = daysOf(state.month);
  const weeks = weeksOf(days);
  const partialFirst = days[0] !== undefined && mondayIndex(days[0]) !== 0;
  const dowByDate = new Map(days.map((d) => [d, dowOf(d)]));
  const procById = indexProcesses(state.processes);
  const empWorkDays = new Map<string, Set<string>>();
  for (const emp of state.employees) {
    empWorkDays.set(
      emp.id,
      new Set(days.filter((d) => employeeHasWork(emp, d, procById, state.holidays))),
    );
  }
  const leaveKeys = new Set(state.leaves.map((l) => cellKey(l.employeeId, l.date)));
  const holidaySet = new Set(state.holidays.map((h) => h.date));
  const rng = mulberry32(monthSeed(state.month, seed) ^ 0x9e3779b9);

  let best = state;
  let bestIssues = validate(best);
  let bestMandatory = mandatoryPenalty(bestIssues);
  let bestScore = scoreRoster(best, bestIssues);
  let evaluations = 0;

  const tryCandidate = (cand: AppState): boolean => {
    evaluations++;
    const candIssues = validate(cand);
    const candMandatory = mandatoryPenalty(candIssues);
    if (candMandatory > bestMandatory) return false;
    const candScore = scoreRoster(cand, candIssues);
    if (candScore < bestScore) {
      best = cand;
      bestIssues = candIssues;
      bestMandatory = candMandatory;
      bestScore = candScore;
      return true;
    }
    return false;
  };

  while (evaluations < maxEvaluations) {
    const ruleEmps = new Set(
      bestIssues.filter((i) => i.severity === 'rule' && i.employeeId).map((i) => i.employeeId!),
    );
    const prefEmps = new Set(
      bestIssues
        .filter((i) => i.severity === 'preference' && i.employeeId)
        .map((i) => i.employeeId!),
    );
    // Try rule-violating staff first, followed by remaining preference-violating staff.
    const targetEmps = [
      ...best.employees.filter((e) => ruleEmps.has(e.id)),
      ...best.employees.filter((e) => !ruleEmps.has(e.id) && prefEmps.has(e.id)),
    ];

    let improved = false;
    for (const emp of targetEmps) {
      if (evaluations >= maxEvaluations) break;
      if (ruleEmps.has(emp.id)) {
        const chained = buildChainedStreakFix(
          best,
          emp,
          weeks,
          days,
          partialFirst,
          procById,
          leaveKeys,
          holidaySet,
          seed,
        );
        if (chained && tryCandidate(chained)) {
          improved = true;
          break;
        }
        const forward = buildForwardStreakFix(
          best,
          emp,
          weeks,
          days,
          partialFirst,
          procById,
          leaveKeys,
          holidaySet,
          seed,
        );
        if (forward && tryCandidate(forward)) {
          improved = true;
          break;
        }
      }

      const empWork = empWorkDays.get(emp.id) ?? new Set<string>();
      const empCarry = Math.max(0, best.carryOverStreaks?.[emp.id] ?? 0);
      const beforeLocal = employeeLocalCost(
        emp,
        best.roster,
        days,
        best.settings.maxConsecutive,
        partialFirst,
        dowByDate,
        empWork,
        empCarry,
      );
      const manualCovDates = manualCoverDatesFor(best, emp.id);
      const weekOrder = [...weeks];
      if (!ruleEmps.has(emp.id) && weekOrder.length > 1) {
        const rot = Math.floor(rng() * weekOrder.length);
        weekOrder.push(...weekOrder.splice(0, rot));
      }

      const candidateSwaps: { from: string; to: string; localScore: number }[] = [];
      for (const wk of weekOrder) {
        const offs = wk.filter((d) =>
          canUseAsOffSource(emp, d, best.roster, best, procById, leaveKeys, holidaySet),
        );
        const works = wk.filter((d) =>
          canUseAsOffTarget(emp, d, best.roster, best, procById, leaveKeys, manualCovDates),
        );
        for (const from of offs) {
          for (const to of works) {
            const trialRoster = {
              ...best.roster,
              [cellKey(emp.id, from)]: 'W' as const,
              [cellKey(emp.id, to)]: 'WO' as const,
            };
            const afterLocal = employeeLocalCost(
              emp,
              trialRoster,
              days,
              best.settings.maxConsecutive,
              partialFirst,
              dowByDate,
              empWork,
              empCarry,
            );
            if (afterLocal < beforeLocal) {
              candidateSwaps.push({ from, to, localScore: afterLocal });
            }
          }
        }
      }

      candidateSwaps.sort(
        (a, b) =>
          a.localScore - b.localScore || a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
      );
      for (const sw of candidateSwaps.slice(0, 6)) {
        if (evaluations >= maxEvaluations) break;
        const nextRoster = {
          ...best.roster,
          [cellKey(emp.id, sw.from)]: 'W' as const,
          [cellKey(emp.id, sw.to)]: 'WO' as const,
        };
        const swapped = resolveCoverage(
          { ...best, roster: nextRoster },
          [sw.from, sw.to],
          true,
          seed,
        );
        if (tryCandidate(swapped)) {
          improved = true;
          break;
        }
      }
      if (improved) break;
    }

    if (improved) continue;

    const fair = computeFairnessReport(best);
    if (fair.backupCoverSpread > 1 && evaluations < maxEvaluations) {
      const maxCov = Math.max(...fair.employees.map((e) => e.backupCovers));
      const overloadedEmps = new Set(
        fair.employees.filter((e) => e.backupCovers === maxCov).map((e) => e.employeeId),
      );
      for (let idx = 0; idx < best.covers.length && evaluations < maxEvaluations; idx++) {
        const cov = best.covers[idx]!;
        if (cov.origin !== 'auto' || !overloadedEmps.has(cov.employeeId)) continue;
        const proc = procById.get(cov.processId);
        if (!proc) continue;
        const without: CoverAssignment[] = best.covers.filter((_, i) => i !== idx);
        const alt = findBackupCandidates({ ...best, covers: without }, proc, cov.date, seed).find(
          (c) => c.eligible && c.employee.id !== cov.employeeId && c.monthlyCovers + 1 < maxCov,
        );
        if (!alt) continue;
        const nextCovers = [...without, { ...cov, employeeId: alt.employee.id }];
        if (tryCandidate({ ...best, covers: nextCovers })) {
          improved = true;
          break;
        }
      }
    }

    if (!improved) break;
  }

  return best;
}
