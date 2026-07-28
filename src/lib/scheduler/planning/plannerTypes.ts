/**
 * src/lib/scheduler/planning/plannerTypes.ts
 *
 * Milestone 5 (Planning redesign): shared type definitions for the
 * planning module's validation report. Extracted into their own file so
 * preRunValidator.ts (and, later, whatever calls it) share one canonical
 * shape rather than each defining an ad-hoc report type.
 */

export type PlanningIssueSeverity = 'blocking' | 'warning';

export type PlanningIssueCategory =
  | 'section'
  | 'assignment'
  | 'faculty'
  | 'room'
  | 'timeslot'
  | 'rule';

/**
 * A single problem (or noteworthy condition) found while validating a
 * session's readiness to run. `suggestedAction` is folded directly onto
 * the issue rather than kept as a separate parallel array, so the two
 * can never drift out of index-alignment with each other.
 */
export interface PlanningIssue {
  severity:             PlanningIssueSeverity;
  category:             PlanningIssueCategory;
  message:              string;
  suggestedAction:      string;
  /** Count of entities this issue affects, when that's a meaningful number. */
  affectedEntityCount?: number;
  /** A single specific entity this issue points to, when there is one. */
  affectedEntity?: { type: string; id: number; label: string };
}

/**
 * The complete result of validating a session. `canProceed` is derived
 * (true iff blockingCount === 0) — it is not an independent flag that
 * could fall out of sync with the issues array.
 */
export interface PlanningReport {
  summary: {
    canProceed:    boolean;
    blockingCount: number;
    warningCount:  number;
  };
  statistics: {
    sectionsConsidered:      number;
    assignmentsExisting:     number;
    coursesRequired:         number;
    coursesMissingFaculty:   number;
  };
  issues:          PlanningIssue[];
  executionTimeMs: number;
}