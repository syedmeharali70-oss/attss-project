/**
 * lib/scheduler/config.ts
 *
 * Central configuration for the AUTTSS timetable generator.
 * All tunable constants live here. No magic numbers anywhere in other
 * scheduler modules — every constant must have a name and a justification.
 *
 * ── Penalty calibration ────────────────────────────────────────────────────
 * The dominance invariant must always hold:
 *
 *   hardViolationPenalty × 1 > softPenaltyScale × maxWeight × maxUnits
 *
 * Derivation at worst-case scale (500 schedulable units, max weight 100):
 *   max total soft = softPenaltyScale × maxWeight × maxUnits
 *                  = 1_000 × 100 × (4 × 1_000)
 *                  = 400_000_000
 *
 * hardViolationPenalty = 800_000_000 > 400_000_000 ✅ (at 1000-unit target scale)
 * Safety factor: 2× over worst case (based on ≈4 soft violations per unit at 1000 units).
 *
 * Note: maxWeight=100 comes from the Zod validation ceiling on
 * SoftConstraintConfig.weight (see validation.ts). If that ceiling changes,
 * re-derive the minimum safe hardViolationPenalty.
 */

export const SCHEDULER_CONFIG = {
  // ── Genetic Algorithm ─────────────────────────────────────────────────────

  /** Number of chromosomes in the population. */
  populationSize: 30,

  /** Maximum number of generations before returning the best result found. */
  maxGenerations: 200,

  /**
   * Per-gene probability of random re-assignment during mutation.
   * Applied independently to each gene in the chromosome.
   */
  mutationRate: 0.05,

  /**
   * Probability that two parent chromosomes undergo single-point crossover.
   * When not triggered, the offspring is a clone of the selected parent.
   */
  crossoverRate: 0.80,

  /**
   * Number of top chromosomes copied unchanged into the next generation.
   * Prevents the best solution found from being lost to crossover/mutation.
   */
  elitismCount: 2,

  /**
   * Competitors drawn per tournament selection round.
   * Higher = stronger selection pressure toward fitter solutions.
   */
  tournamentSize: 3,

  /**
   * Stop early if the best fitness score has not improved for this many
   * consecutive generations (stagnation guard).
   */
  stagnationLimit: 50,

  // ── Fitness scoring ───────────────────────────────────────────────────────

  /**
   * Penalty per hard constraint violation.
   * Must be STRICTLY GREATER than the maximum achievable total soft penalty.
   *
   *   max total soft = softPenaltyScale × maxWeight × (4 × maxUnits)
   *
   * At the stated target scale of 1000 schedulable units:
   *   max total soft = 1_000 × 100 × (4 × 1_000) = 400_000_000
   *
   * hardViolationPenalty = 800_000_000 (2× safety margin over worst case).
   * If deployment scale grows beyond 1000 schedulable units, increase proportionally.
   *
   * Note: the previous value of 400_000_000 was derived for 500 units. At 1000 units,
   * max soft equals hardViolationPenalty exactly — the invariant fails (> becomes =).
   * Corrected here for the stated target scale.
   */
  hardViolationPenalty: 800_000_000,

  /**
   * Scale factor applied to normalized soft constraint penalties.
   * A constraint with weight=1 (default) contributes at most softPenaltyScale
   * per violation. Maximum per-violation soft cost = maxWeight × softPenaltyScale
   * = 100 × 1_000 = 100_000.
   */
  softPenaltyScale: 1_000,

  // ── TimetableStaging ──────────────────────────────────────────────────────

  /**
   * Flush the staging buffer to the database every N generations.
   * The buffer accumulates one row-set per generation in memory and writes
   * them in a single createMany() call every stagingBufferSize generations,
   * avoiding 300 individual database round-trips during a 300-generation run.
   *
   * Set to 1 to flush after every single generation (maximum observability).
   * Set higher to reduce database write frequency at the cost of observability
   * granularity if the process crashes.
   */
  stagingBufferSize: 10,

  // ── Engine ───────────────────────────────────────────────────────────────

  /**
   * Maximum number of (faculty, room, slot) combinations tried per unit
   * during greedy chromosome initialisation before accepting the best
   * conflict-score seen so far. Caps worst-case init time for highly
   * constrained units whose full candidate volume (F × R × S) could be
   * very large. Must be > 0. Tune upward if greedy quality is poor on
   * real data; tune downward if initialisation is the measured bottleneck.
   */
  maxPlacementAttempts: 200,

  // ── Writer ────────────────────────────────────────────────────────────────

  /**
   * Maximum rows per createMany() call when persisting TimetableEntry.
   * Relevant only when schedulable unit count approaches the thousands.
   * At FYP scale (≤ 500 units), a single createMany handles everything.
   */
  entryInsertChunkSize: 500,

  // ── Random number generation ──────────────────────────────────────────────
  /**
   * The scheduler uses Math.random() throughout.
   * A seedable RNG is intentionally NOT used because:
   *   1. Exact reproducibility is not required for a FYP demonstration.
   *   2. The GA goal is showing consistent improvement across runs, not
   *      producing identical outputs.
   *   3. Introducing a seedable RNG adds ~30 lines of code for zero benefit
   *      at this scope.
   * If reproducibility is needed in future (e.g. automated regression tests),
   * replace calls to Math.random() in utils.ts with a seeded generator and
   * store the seed in SchedulingSession.algorithm (e.g. "GA:seed=42").
   */
} as const;

export type SchedulerConfig = typeof SCHEDULER_CONFIG;