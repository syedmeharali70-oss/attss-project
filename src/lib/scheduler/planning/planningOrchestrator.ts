/**
 * src/lib/scheduler/planning/planningOrchestrator.ts
 *
 * Milestone 6 (Planning redesign): the single entry point that ties
 * assignment generation and validation together into one call —
 * "Planning" as a concept, without merging the two files underneath it.
 *
 * planSession() does up to two things, in order:
 *   1. generateMissingAssignments() — idempotent, insert-missing-only.
 *      Safe to call on any session in any state: a session that already
 *      has every assignment it needs is a no-op (0 created).
 *      SKIPPED ENTIRELY when options.dryRun is true — see below.
 *   2. validateSessionForRun() — comprehensive, read-only, never throws.
 *      Always runs, dry run or not.
 *
 * ── Fix (post-Milestone-6 review): dryRun must be truly non-destructive ────
 * Previously this function always called generateMissingAssignments(),
 * which meant a "dry run" still inserted real SectionCourseAssignment
 * rows — a genuine database mutation despite being documented and
 * presented to the caller as non-destructive. When options.dryRun is
 * true, generation is skipped entirely; only the read-only validator
 * runs, against whatever is currently persisted. This is an honest
 * tradeoff: a dry run on a session with zero existing assignments will
 * report "assignments missing" as a blocking issue rather than showing
 * what generation would produce — but it guarantees zero writes, which
 * is what "dry run" has to mean. assignmentGenerator.ts itself is not
 * modified — this is purely a sequencing decision in the orchestrator.
 *
 * This file still contains NO new checks, NO new generation logic, and
 * NO validation rules of its own — the dryRun branch is "call step 1, or
 * don't," which is sequencing, not a business rule.
 *
 * generateMissingAssignments() is the only piece that can throw
 * (AssignmentGenerationError, only if the session doesn't exist).
 * Callers of planSession() are expected to have already confirmed the
 * session exists (e.g. via a prior CAS claim in the Run endpoint) —
 * under that precondition this error path is unreachable in practice,
 * but it is not swallowed here; it propagates to the caller exactly as
 * generateMissingAssignments() itself would throw it. This only applies
 * when dryRun is false, since dryRun never calls the generator at all.
 */

import {
  generateMissingAssignments,
  type AssignmentGenerationResult,
} from './assignmentGenerator';
import { validateSessionForRun } from './preRunValidator';
import type { PlanningReport } from './plannerTypes';

export interface PlanningSessionOptions {
  /**
   * When true, generateMissingAssignments() is never called — only the
   * read-only validator runs, against whatever is currently persisted.
   * Guarantees zero database writes from this call. Default: false.
   */
  dryRun?: boolean;
}

export interface PlanningSessionResult {
  /**
   * Undefined when options.dryRun was true — generation never ran, so
   * there is no generation result to report. Callers must not assume
   * this is always present; check options.dryRun (or the absence of
   * this field) before reading it.
   */
  generation?: AssignmentGenerationResult;
  report:       PlanningReport;
  timings: {
    /** 0 when dryRun skipped generation entirely. */
    assignmentGenerationMs: number;
    validationMs:           number;
  };
}

/**
 * Generates any missing assignments (unless dryRun is true), then
 * validates the session's readiness to run. Returns both results
 * together with a timing breakdown for each step actually performed.
 *
 * @param sessionId — the SchedulingSession to plan
 * @param options   — { dryRun } — when true, skips generation entirely
 */
export async function planSession(
  sessionId: number,
  options: PlanningSessionOptions = {},
): Promise<PlanningSessionResult> {
  const { dryRun = false } = options;

  let generation: AssignmentGenerationResult | undefined;
  let assignmentGenerationMs = 0;

  if (!dryRun) {
    const genStart = Date.now();
    generation = await generateMissingAssignments(sessionId);
    assignmentGenerationMs = Date.now() - genStart;
  }

  const valStart = Date.now();
  const report = await validateSessionForRun(sessionId);
  const validationMs = Date.now() - valStart;

  return {
    generation,
    report,
    timings: { assignmentGenerationMs, validationMs },
  };
}