/**
 * lib/scheduler/engine.ts
 *
 * Phase 17C-1 + 17C-2 + 17C-3: Complete GA engine (minus writer).
 *
 * Phase 17C-1 (initialisation layer):
 *   computeCandidateVolume        — placement difficulty metric for one unit
 *   sortUnitsByConstraintDensity  — orders units for greedy placement
 *   scorePlacement                — explicit conflict-cost formula for one candidate triple
 *   findBestPlacement             — selects the best (faculty, room, slot) for one unit
 *   commitPlacement               — writes a gene and updates the local occupancy maps
 *   createGreedyChromosome        — builds one complete chromosome via greedy placement
 *
 * Phase 17C-2 (genetic operators):
 *   tournamentSelect              — selects one chromosome from the population
 *   singlePointCrossover          — combines two chromosomes into one offspring
 *   mutateSingleGene              — replaces one gene with a new domain-valid placement
 *   mutateChromosome              — applies per-gene mutation across a full chromosome
 *
 * Phase 17C-3 (evolution loop):
 *   createInitialPopulation       — 80% greedy + 20% diversified-greedy chromosomes
 *   evaluatePopulation            — scores all chromosomes (detailed=false)
 *   applyElitism                  — deep-copies the top-N chromosomes
 *   evolveOneGeneration           — selection + crossover + mutation + elitism
 *   runGA                         — the public entry point; returns EngineResult
 *
 * Persistence (TimetableStaging, TimetableEntry, ConstraintViolation) is
 * implemented in writer.ts (Phase 17D).
 *
 * ── Position invariant ──────────────────────────────────────────────────────
 * chromosome[i].unitId === input.units[i].id  for every i in [0, units.length)
 *
 * This invariant is what makes single-point crossover safe and what allows
 * evaluateFitness to read chromosome[i] and find the unit for units[i].
 *
 * createGreedyChromosome decides WHEN to place each unit (sorted by candidate
 * volume ascending), but always writes the resulting gene at chromosome[i]
 * where i = maps.unitIndex.get(unit.id) — the unit's original position in
 * input.units[]. The sorted order controls placement scheduling; the original
 * index controls storage. These are intentionally separate concerns.
 *
 * ── Placement scoring ────────────────────────────────────────────────────────
 * Hard conflict (faculty/room/section double-booking): cost += 100
 * Soft miss (hint not respected):                      cost += 1
 * Conflict-free, hint-respecting placement:            cost  = 0  (optimal)
 *
 * findBestPlacement always returns the minimum-cost placement found within
 * min(SCHEDULER_CONFIG.maxPlacementAttempts, F×R×S) iterations. Every room
 * candidate is evaluated — random room sampling is not used. If all combinations
 * have hard conflicts, the one with the lowest hard-conflict count is returned.
 */

import { SCHEDULER_CONFIG } from './config';
import type {
  SchedulerInput,
  SchedulerMaps,
  SchedulableUnit,
  Population,
  FitnessResult,
  EngineResult,
  Chromosome,
  Gene,
  AvailabilityType,
  EffectiveWorkload,
} from './types';
import { randomInt, withProbability, randomFrom, shuffleInPlace, argMin, isWindowCompatibleWithShift } from './utils';
import { evaluateFitness } from './fitness';
import { checkDoubleBookings, checkFacultyWorkloadExceeded, wouldExceedWorkload, V } from './constraints';

// ── Local occupancy tracking ─────────────────────────────────────────────────
//
// During greedy initialisation, we maintain a local ResourceMaps object that
// records which slots are already occupied by which resources within the
// chromosome being constructed. This mirrors the ResourceMaps type from
// constraints.ts but is kept separate to avoid confusion with the static
// SchedulerMaps from loader.ts.
//
// Structured identically to constraints.ResourceMaps (constraints.ts)
// so that the engine can share the same occupancy-tracking structure with
// the GA operators in Phase 17C-2 without duplication.

interface LocalOccupancy {
  /** facultyId → set of slotIds already assigned to this faculty */
  facultySlots:  Map<number, Set<number>>;
  /** roomId → set of slotIds already assigned to this room */
  roomSlots:     Map<number, Set<number>>;
  /** sectionId → set of slotIds already assigned to this section */
  sectionSlots:  Map<number, Set<number>>;
  /** facultyId → total minutes already committed to them in this chromosome —
   *  tracked incrementally so scorePlacement/mutation can check the hard
   *  maxWeeklyHours cap without rescanning the whole chromosome each time. */
  facultyMinutes: Map<number, number>;
}

function emptyLocalOccupancy(): LocalOccupancy {
  return {
    facultySlots:   new Map(),
    roomSlots:      new Map(),
    sectionSlots:   new Map(),
    facultyMinutes: new Map(),
  };
}

function addToSet(map: Map<number, Set<number>>, key: number, value: number): void {
  let s = map.get(key);
  if (!s) { s = new Set(); map.set(key, s); }
  s.add(value);
}

function addToMinutes(map: Map<number, number>, key: number, mins: number): void {
  map.set(key, (map.get(key) ?? 0) + mins);
}

/**
 * Resolves a gene's starting slotId + its unit's durationMins to the full
 * set of atomic TimeSlot IDs it actually occupies. Every occupancy/conflict
 * function below calls this instead of treating gene.slotId as the sole
 * occupied slot — that assumption is exactly what the atomic-slot migration
 * removes. Returns [slotId] as a defensive fallback if no matching
 * CompositeWindow is found (should not happen for a validly-placed gene,
 * but never silently drops the slot the gene actually claims).
 */
function resolveAtomicSlots(
  slotId:       number,
  durationMins: number,
  maps:         SchedulerMaps,
): number[] {
  const window = maps.windowByStartAndDuration.get(`${slotId}:${durationMins}`);
  return window ? window.atomicSlotIds : [slotId];
}

// ── Placement difficulty ─────────────────────────────────────────────────────

/**
 * Compute the static Candidate Volume for a unit:
 *   CV(U) = |qualifiedFaculty[courseId]|
 *         × |roomCandidates[unitId]|
 *         × |slotsByDuration[durationMins]|
 *
 * A lower CV means fewer valid placements before occupancy constraints are
 * applied — the unit is harder to place and should be scheduled first.
 * O(1): three Map.get() calls, each returning an array whose length we read.
 */
export function computeCandidateVolume(
  unit:  SchedulableUnit,
  input: SchedulerInput,
): number {
  const { maps } = input;
  const facultyCount = (maps.qualifiedFaculty.get(unit.courseId)  ?? []).length;
  const roomCount    = (maps.roomCandidates.get(unit.id)           ?? []).length;
  const slotCount    = (maps.slotsByDuration.get(unit.durationMins) ?? []).length;
  return facultyCount * roomCount * slotCount;
}

/**
 * Return a new array of units sorted by ascending Candidate Volume (CV).
 *
 * Sort keys in priority order:
 *   1. CV ascending           — most constrained unit placed first
 *   2. durationMins descending — among equal-CV units, longer sessions are harder
 *                                to place later (fewer matching slots remain)
 *   3. sectionId ascending    — groups a section's units together, reducing
 *                                section double-booking during sequential placement
 *
 * The input array is NOT mutated.
 * O(U log U) where U = units.length.
 */
export function sortUnitsByConstraintDensity(
  units: readonly SchedulableUnit[],
  input: SchedulerInput,
): SchedulableUnit[] {
  const withCV = units.map((u) => ({
    unit: u,
    cv:   computeCandidateVolume(u, input),
  }));

  withCV.sort((a, b) => {
    if (a.cv !== b.cv) return a.cv - b.cv;
    // CV tie: place longer-duration units first — they have fewer matching slots
    // and become harder to schedule once shorter-duration units have consumed time slots.
    if (a.unit.durationMins !== b.unit.durationMins) return b.unit.durationMins - a.unit.durationMins;
    // Duration tie: group by section to reduce section double-booking risk.
    return a.unit.sectionId - b.unit.sectionId;
  });

  return withCV.map((x) => x.unit);
}

// ── Placement scoring ─────────────────────────────────────────────────────────

/** Hard-conflict penalty weight. Any placement with ≥1 hard conflict scores ≥ 100. */
const CONFLICT_COST_HARD = 100;

/**
 * Soft-miss penalty weight for a hint not respected.
 * A conflict-free placement that misses both hints scores ≤ 2,
 * which is always preferred over any hard conflict (≥ 100).
 */
const CONFLICT_COST_HINT = 1;

/**
 * Shared availability check — the single source of truth for "is this
 * faculty available for this slot", used by both scorePlacement (below,
 * construction-time) and mutateSingleGene (mutation-time), so the two can
 * never drift apart on what "available" means.
 *
 * Mirrors the exact semantics already established and audited in
 * constraints.ts's checkFacultyUnavailability: no record for this faculty
 * at all → available; no record for this specific slot → available; a
 * record whose availabilityType is anything other than 'unavailable'
 * (e.g. 'preferred', 'available') → available. Only an explicit
 * 'unavailable' record makes this false.
 *
 * Pure. O(1): two Map.get() calls.
 */
function isFacultyAvailable(
  facultyId:              number,
  atomicSlotIds:          number[],
  facultyAvailabilityMap: Map<number, Map<number, AvailabilityType>>,
): boolean {
  const slotMap = facultyAvailabilityMap.get(facultyId);
  if (!slotMap) return true; // no records at all → available
  // A window is only available if EVERY atomic slot it consumes is —
  // a faculty member unavailable for just the middle hour of a 3-hour
  // theory block must reject the whole window, not just that one slot.
  return atomicSlotIds.every((id) => slotMap.get(id) !== 'unavailable');
}

/**
 * Compute the conflict cost of placing (facultyId, roomId, slotId) for a unit
 * given the current local occupancy.
 *
 * Formula:
 *   cost  = CONFLICT_COST_HARD × (faculty already in slot)
 *          + CONFLICT_COST_HARD × (room already in slot)
 *          + CONFLICT_COST_HARD × (section already in slot)
 *          + CONFLICT_COST_HARD × (faculty explicitly unavailable for slot)
 *          + CONFLICT_COST_HINT × (hintFacultyId set and not matched)
 *          + CONFLICT_COST_HINT × (hintRoomId set and not matched)
 *
 * Faculty unavailability is weighted identically to the other three hard
 * conflicts, not as a separate penalty tier — an unavailable placement and
 * a double-booked placement are equally unacceptable from this function's
 * point of view, both scoring ≥ 100. This is what makes findBestPlacement's
 * existing lowest-score-wins loop naturally prefer an available placement
 * over an unavailable one whenever both are sampled, without any change to
 * findBestPlacement's own control flow — and naturally fall back to the
 * best-scored option found (possibly still unavailable) if the sampled
 * space contains no available alternative, which is the "last resort"
 * behavior by construction, not a separately-coded case.
 *
 * Returns 0 for a perfectly conflict-free, hint-respecting, available placement.
 * Returns 1–2 for a conflict-free, available placement that misses one or both hints.
 * Returns ≥ 100 for any placement with a hard conflict or an unavailable faculty.
 *
 * Pure. Does not modify occupancy or facultyAvailabilityMap.
 * O(1): three Set.has() calls, one isFacultyAvailable() call, two comparisons.
 */
export function scorePlacement(
  unit:                    SchedulableUnit,
  facultyId:               number,
  roomId:                  number,
  slotId:                  number,
  occupancy:               LocalOccupancy,
  facultyAvailabilityMap:  Map<number, Map<number, AvailabilityType>>,
  effectiveWorkload:       Map<number, EffectiveWorkload>,
  atomicSlotIds:           number[],
): number {
  // A window conflicts if ANY of its atomic slots is already occupied for
  // that resource — this is the actual fix the atomic-slot migration is
  // for: session A=[2,3,4] and session B=[3,4] must conflict even though
  // their starting slotIds differ.
  const facultyOccupied = occupancy.facultySlots.get(facultyId);
  const roomOccupied     = occupancy.roomSlots.get(roomId);
  const sectionOccupied  = occupancy.sectionSlots.get(unit.sectionId);

  const facultyConflict    = (facultyOccupied  && atomicSlotIds.some((id) => facultyOccupied.has(id)))  ? 1 : 0;
  const roomConflict       = (roomOccupied     && atomicSlotIds.some((id) => roomOccupied.has(id)))     ? 1 : 0;
  const sectionConflict    = (sectionOccupied  && atomicSlotIds.some((id) => sectionOccupied.has(id)))  ? 1 : 0;
  const facultyUnavailable = isFacultyAvailable(facultyId, atomicSlotIds, facultyAvailabilityMap) ? 0 : 1;
  // Hard: would this placement push the faculty member over their configured
  // maxWeeklyHours? respectsFacultyPolicy=false genes are exempt (admin-
  // authorised override), matching checkFacultyWorkloadExceeded's own rule.
  const workloadExceeded = (unit.respectsFacultyPolicy && wouldExceedWorkload(facultyId, unit.durationMins, occupancy.facultyMinutes, effectiveWorkload)) ? 1 : 0;

  const facultyHintMiss = (unit.hintFacultyId !== null && facultyId !== unit.hintFacultyId) ? 1 : 0;
  const roomHintMiss    = (unit.hintRoomId    !== null && roomId    !== unit.hintRoomId)    ? 1 : 0;

  return (CONFLICT_COST_HARD * (facultyConflict + roomConflict + sectionConflict + facultyUnavailable + workloadExceeded))
       + (CONFLICT_COST_HINT * (facultyHintMiss + roomHintMiss));
}

// ── Placement selection ────────────────────────────────────────────────────────

/** Return type for findBestPlacement — never null. */
export interface PlacementResult {
  facultyId: number;
  roomId:    number;
  slotId:    number;
  score:     number;  // the conflict-cost score of this placement
}

/**
 * Find the best available (faculty, room, slot) triple for a unit given the
 * current local occupancy state.
 *
 * Algorithm:
 *   1. Shuffle all three candidate lists independently so each chromosome
 *      sees a different ordering, producing population diversity.
 *   2. Compute the effective iteration limit:
 *        min(maxPlacementAttempts, F × R × S)
 *      This avoids redundant work when the candidate space is small — if only
 *      6 combinations exist, we score all 6 exactly once rather than running
 *      200 iterations over the same 6 combinations repeatedly.
 *   3. Pre-check whether at least one (faculty, slot) pair among the
 *      candidates has the faculty available (O(F × S), independent of the
 *      shuffle). If so, unavailable (faculty, slot) pairs are pruned in
 *      step 4 below — skipped before scoring, not counted against the
 *      iteration limit — so the limited iteration budget is spent comparing
 *      genuinely viable combinations instead of ones already known to
 *      violate availability. If no available pair exists at all, nothing is
 *      pruned and every combination is scored, exactly as before this
 *      pre-check existed.
 *   4. Iterate the triple nested loop (faculty × room × slot), scoring each
 *      non-pruned combination with scorePlacement.
 *   5. Track the best (lowest-score) placement seen. Short-circuit immediately
 *      on score 0 — no hint misses, no hard conflicts, nothing better exists.
 *   6. Return the best found. Never returns null — the loader solvability check
 *      guarantees all three candidate lists are non-empty.
 *
 * Pure in intent: reads occupancy and maps, does not modify either.
 * O(F × S) for the pruning pre-check, plus
 * O(min(maxPlacementAttempts, F × R × S)) for the main loop, where
 * F = qualified faculty, R = candidate rooms, S = matching slots.
 */
export function findBestPlacement(
  unit:      SchedulableUnit,
  occupancy: LocalOccupancy,
  input:     SchedulerInput,
): PlacementResult {
  const { maps } = input;
  const { maxPlacementAttempts } = SCHEDULER_CONFIG;

  const facultyCandidates = maps.qualifiedFaculty.get(unit.courseId)    ?? [];
  const roomCandidates    = maps.roomCandidates.get(unit.id)             ?? [];
  const allSlotCandidates = maps.slotsByDuration.get(unit.durationMins)  ?? [];

  // Shift compatibility: a section's shift (MORNING/EVENING) restricts
  // which windows are valid for it at all — this was previously unfiltered
  // (TimeSlot itself has no shift field, and no constraint anywhere ever
  // read section.shift during placement), which is exactly why EVENING
  // sections could receive morning windows. Filtering here means an
  // incompatible window is never even a candidate, for both fresh
  // placement (createGreedyChromosome) and repair (repairChromosome calls
  // this same function).
  const unitSection    = maps.sectionById.get(unit.sectionId);
  const slotCandidates = unitSection
    ? allSlotCandidates.filter((w) => isWindowCompatibleWithShift(w, unitSection.shift))
    : allSlotCandidates; // defensive — should never miss, mirrors other defensive lookups in this function

  // Guaranteed non-empty by the loader solvability check, but a defensive
  // guard produces a clear error rather than a silent bad placement.
  if (facultyCandidates.length === 0 || roomCandidates.length === 0 || slotCandidates.length === 0) {
    throw new Error(
      `No candidates for unit "${unit.id}": ` +
      `faculty=${facultyCandidates.length}, room=${roomCandidates.length}, slot=${slotCandidates.length}. ` +
      `This should have been caught by the loader solvability check.`
    );
  }

  // Shuffle all three lists so different chromosomes explore different orderings.
  // This is the primary source of population diversity in the greedy chromosomes.
  const shuffledFaculty = shuffleInPlace([...facultyCandidates]);
  const shuffledRooms   = shuffleInPlace([...roomCandidates]);
  const shuffledSlots   = shuffleInPlace([...slotCandidates]);

  // Effective iteration limit: no point iterating beyond the total number of
  // distinct combinations. When F×R×S ≤ maxPlacementAttempts the loops exhaust
  // naturally and this cap has no effect; when F×R×S > maxPlacementAttempts the
  // cap prevents unnecessary work on large candidate spaces.
  const totalCombinations = facultyCandidates.length * roomCandidates.length * slotCandidates.length;
  const iterationLimit    = Math.min(maxPlacementAttempts, totalCombinations);

  // Pruning check: does at least one (faculty, slot) combination exist where
  // the faculty is available? Room doesn't factor into availability, so this
  // is checked over faculty × slot only, independent of shuffling — existence
  // doesn't depend on order. If true, unavailable (faculty, slot) pairs are
  // skipped below before scoring — scorePlacement is never called for them,
  // and they never consume iteration budget. If false (every combination is
  // unavailable), nothing is skipped and the loop below scores every
  // combination exactly as before this optimisation — scorePlacement's
  // availability term remains the deciding factor in that fallback case.
  const anyAvailableCombo = facultyCandidates.some((facultyId) =>
    slotCandidates.some((window) => isFacultyAvailable(facultyId, window.atomicSlotIds, maps.facultyAvailabilityMap)),
  );

  let bestFacultyId = shuffledFaculty[0];
  let bestRoomId    = shuffledRooms[0];
  let bestSlotId    = shuffledSlots[0].atomicSlotIds[0];
  let bestScore     = Infinity;
  let attempts      = 0;

  outer:
  for (const facultyId of shuffledFaculty) {
    for (const roomId of shuffledRooms) {
      for (const window of shuffledSlots) {
        if (anyAvailableCombo && !isFacultyAvailable(facultyId, window.atomicSlotIds, maps.facultyAvailabilityMap)) {
          continue; // known-bad combination pruned before scoring — not counted as an attempt
        }

        const score = scorePlacement(unit, facultyId, roomId, window.atomicSlotIds[0], occupancy, maps.facultyAvailabilityMap, maps.effectiveWorkload, window.atomicSlotIds);

        if (score < bestScore) {
          bestScore     = score;
          bestFacultyId = facultyId;
          bestRoomId    = roomId;
          bestSlotId    = window.atomicSlotIds[0];
        }

        // Score 0 is optimal: conflict-free and hint-respecting. No better exists.
        if (bestScore === 0) break outer;

        attempts++;
        if (attempts >= iterationLimit) break outer;
      }
    }
  }

  return {
    facultyId: bestFacultyId,
    roomId:    bestRoomId,
    slotId:    bestSlotId,
    score:     bestScore,
  };
}

// ── Placement commitment ───────────────────────────────────────────────────────

/**
 * Write a gene into the chromosome at the unit's original index and update
 * the local occupancy maps to reflect the new placement.
 *
 * This is the ONLY function that mutates the chromosome array and the
 * occupancy maps. All other functions in this module are pure.
 *
 * The chromosome index is retrieved via maps.unitIndex.get(unit.id), which
 * gives the unit's position in the ORIGINAL input.units[] array. This is
 * intentionally different from the sorted order used by createGreedyChromosome
 * to decide when to place each unit — see the position invariant note in the
 * file header.
 *
 * O(1): one Map.get for the index, three Set mutations for occupancy.
 */
export function commitPlacement(
  unit:      SchedulableUnit,
  placement: PlacementResult,
  chromosome: Gene[],
  occupancy:  LocalOccupancy,
  input:      SchedulerInput,
): void {
  const originalIndex = input.maps.unitIndex.get(unit.id);
  if (originalIndex === undefined) {
    throw new Error(
      `unitIndex missing entry for unit "${unit.id}". ` +
      `This indicates a mismatch between input.units and maps.unitIndex.`
    );
  }

  chromosome[originalIndex] = {
    unitId:    unit.id,
    facultyId: placement.facultyId,
    roomId:    placement.roomId,
    slotId:    placement.slotId,
  };

  // Record occupancy so subsequent placements see this gene as taken.
  // Resolve the FULL atomic window this gene occupies — a 180-min theory
  // placement must mark all 3 atomic slots occupied, not just the one
  // gene.slotId stores, or a later placement could be scored as
  // conflict-free against slots this gene actually consumes.
  const atomicSlotIds = resolveAtomicSlots(placement.slotId, unit.durationMins, input.maps);
  for (const atomicId of atomicSlotIds) {
    addToSet(occupancy.facultySlots,  placement.facultyId,  atomicId);
    addToSet(occupancy.roomSlots,     placement.roomId,     atomicId);
    addToSet(occupancy.sectionSlots,  unit.sectionId,       atomicId);
  }

  // Only policy-respecting genes count toward the workload ceiling —
  // mirrors checkFacultyWorkloadExceeded's own respectsFacultyPolicy rule.
  if (unit.respectsFacultyPolicy) {
    addToMinutes(occupancy.facultyMinutes, placement.facultyId, unit.durationMins);
  }
}

// ── Greedy chromosome construction ────────────────────────────────────────────

/**
 * Build one chromosome using the greedy placement algorithm.
 *
 * Steps:
 *   1. Sort input.units by ascending Candidate Volume to place the most
 *      constrained units first (Most-Constrained heuristic).
 *   2. Initialise an empty LocalOccupancy (no slots yet taken).
 *   3. Pre-allocate the chromosome array of the correct length.
 *   4. For each unit in the sorted order:
 *      a. findBestPlacement selects the lowest-conflict (faculty, room, slot).
 *      b. commitPlacement writes the gene at chromosome[originalIndex] and
 *         updates occupancy.
 *   5. Return the completed chromosome.
 *
 * Position invariant guaranteed:
 *   chromosome[i].unitId === input.units[i].id for all i.
 *
 * Proof sketch (see full proof in the review section below):
 *   - chromosome is pre-allocated with length === input.units.length.
 *   - commitPlacement writes at index maps.unitIndex.get(unit.id), which
 *     was built as: unitIndex.set(units[i].id, i) for every i in loader.ts.
 *   - Therefore for every unit u at original position i:
 *     chromosome[maps.unitIndex.get(u.id)] = chromosome[i] gets a gene
 *     whose .unitId = u.id = input.units[i].id. ✅
 *   - No position is written twice because unitIds are unique (each unit
 *     appears exactly once in input.units).
 *   - No position is unwritten because sortUnitsByConstraintDensity is a
 *     permutation of input.units (same elements, different order), so every
 *     unit is visited exactly once.
 *
 * O(U × min(maxPlacementAttempts, F × R × S)) where U = units, F = avg
 * qualified faculty per course, R = avg candidate rooms, S = avg matching slots.
 */
export function createGreedyChromosome(input: SchedulerInput): Chromosome {
  const { units } = input;

  // Step 1: sort by ascending candidate volume (most constrained first).
  const sortedUnits = sortUnitsByConstraintDensity(units, input);

  // Step 2: empty occupancy — no slots taken yet in this chromosome.
  const occupancy = emptyLocalOccupancy();

  // Step 3: pre-allocate. Using Array.from with a length creates a sparse
  // array with the correct length. commitPlacement fills every position.
  // TypeScript: Gene[] — we know every slot will be written, so the cast
  // to Gene[] after construction is safe. Using unknown[] prevents TSC from
  // treating unwritten slots as valid Gene values before they are filled.
  const chromosome = new Array<Gene>(units.length);

  // Step 4: place each unit in sorted order; write at original index.
  for (const unit of sortedUnits) {
    const placement = findBestPlacement(unit, occupancy, input);
    commitPlacement(unit, placement, chromosome, occupancy, input);
  }

  return chromosome;
}

// ═══════════════════════════════════════════════════════════════════════════════
// Phase 17C-2 — Genetic Operators
// ═══════════════════════════════════════════════════════════════════════════════
//
// All four operators are pure:
//   - tournamentSelect returns a reference to an existing chromosome (no copy).
//   - singlePointCrossover returns a new chromosome built from slices of the parents.
//   - mutateSingleGene returns a new Gene object; the original is never modified.
//   - mutateChromosome returns a new chromosome array; the parent is never modified.
//
// Position invariant preserved throughout:
//   For every chromosome C and every index i: C[i].unitId === input.units[i].id
//
// Mutation never changes unitId: mutateSingleGene constructs the returned Gene
// with unitId: gene.unitId copied verbatim. Only facultyId, roomId, slotId change.
//
// Mutation samples exclusively from the precomputed candidate maps:
//   qualifiedFaculty[courseId]     — guarantees faculty expertise
//   roomCandidates[unitId]         — guarantees room type and capacity
//   slotsByDuration[durationMins]  — guarantees slot duration match

// ── Tournament selection ──────────────────────────────────────────────────────

/**
 * Select one chromosome from the population using tournament selection.
 *
 * Draws tournamentSize indices WITH REPLACEMENT from [0, population.length).
 * Returns a reference to the chromosome with the lowest fitness score among
 * the drawn candidates (lower score = better fitness in the penalty model).
 *
 * Returns a reference, not a copy. The caller must not modify the returned
 * chromosome in place — create a new array if modification is needed.
 *
 * With-replacement is used because at tournamentSize=3 and populationSize=30,
 * the probability of drawing the same index twice is (3/30)² × 3 ≈ 1%,
 * which has no measurable effect on selection pressure. The simpler
 * implementation avoids tracking drawn indices.
 *
 * O(tournamentSize): constant iterations regardless of population size.
 */
export function tournamentSelect(
  population: Population,
  fitnesses:  FitnessResult[],
): Chromosome {
  const { tournamentSize } = SCHEDULER_CONFIG;
  const n = population.length;

  let bestIndex = randomInt(n);

  for (let i = 1; i < tournamentSize; i++) {
    const candidateIndex = randomInt(n);
    if (fitnesses[candidateIndex].score < fitnesses[bestIndex].score) {
      bestIndex = candidateIndex;
    }
  }

  return population[bestIndex];
}

// ── Single-point crossover ────────────────────────────────────────────────────

/**
 * Combine two parent chromosomes into one offspring using single-point crossover.
 *
 * Selects crossover point k uniformly from [1, length-2] inclusive:
 *   offspring = [ ...parentA[0..k-1], ...parentB[k..length-1] ]
 *
 * k ∈ [1, length-2] guarantees both parents contribute at least one gene:
 *   k=1       → parentA[0]              + parentB[1..length-1]
 *   k=length-2 → parentA[0..length-3]   + parentB[length-2..length-1]
 *
 * Position invariant preserved:
 *   parentA[i].unitId === parentB[i].unitId (both chromosomes share the same
 *   position-to-unit mapping). Therefore offspring[i].unitId is correct for
 *   all i regardless of which parent contributes gene i.
 *
 * Returns a new array. Neither parent is modified.
 * Requires chromosome.length >= 3 (must have at least one internal crossover point).
 * Chromosomes shorter than 3 units are not expected in any realistic schedule.
 *
 * O(N) where N = chromosome length (one spread + one slice).
 */
export function singlePointCrossover(
  parentA: Chromosome,
  parentB: Chromosome,
): Chromosome {
  const length = parentA.length;

  // Chromosomes shorter than 3 have no valid internal crossover point where both
  // parents contribute at least one gene (the range [1, length-2] is empty for
  // length < 3). Return a shallow clone of parentA in these degenerate cases.
  // In practice, no real university schedule has fewer than 3 schedulable units,
  // but this guard ensures correct behaviour in edge-case testing.
  if (length < 3) return [...parentA];

  // k ∈ [1, length-2]:  1 + randomInt(length - 2) produces [1, length-2] ✓
  // randomInt(n) returns [0, n-1], so randomInt(length-2) → [0, length-3],
  // and adding 1 shifts the range to [1, length-2].
  const k = 1 + randomInt(length - 2);

  // Array spread of slices: parentA contributes positions 0..k-1,
  // parentB contributes positions k..length-1.
  return [
    ...parentA.slice(0, k),
    ...parentB.slice(k),
  ];
}

// ── Single-gene mutation ──────────────────────────────────────────────────────

/**
 * Maximum extra random draws for slotId when the first draw lands on a slot
 * the mutated gene's faculty has marked unavailable. Deliberately small — a
 * handful of retries is enough to usually find an available alternative
 * when one exists among the candidate slots, without turning mutation into
 * an exhaustive search (that would undermine its role as a diversity
 * operator; see mutateSingleGene's JSDoc below).
 */
/**
 * Replace one gene's resource assignment with a new placement sampled uniformly
 * from the precomputed candidate maps. Returns a new Gene object.
 *
 * Guarantees preserved by candidate map sampling:
 *   qualifiedFaculty[courseId]     → placed faculty is qualified for this course
 *   roomCandidates[unitId]         → placed room satisfies roomTypeRequired and capacity
 *   slotsByDuration[durationMins]  → placed slot matches the required session duration
 *
 * Does NOT guarantee absence of resource conflicts (double-booking, room/
 * section conflicts) — fitness evaluation handles detection of those, and
 * mutation's role there is only to introduce domain-valid variation.
 *
 * Faculty availability is treated differently: once facultyId is drawn, the
 * slot is chosen uniformly at random from the subset of slotCandidates where
 * that faculty is available (via the same isFacultyAvailable() helper
 * scorePlacement uses), not from the full candidate list. Only when that
 * subset is empty — every candidate slot is unavailable for the drawn
 * faculty — does selection fall back to the full slot pool. This is still a
 * uniform random choice, just over a (usually smaller) pre-filtered set
 * rather than the full one; it does not make mutation deterministic, and
 * preserves its role as a source of diversity rather than a repair operator.
 *
 * unitId is NEVER modified. The returned Gene carries the original gene.unitId.
 * This preserves the position invariant: mutation changes what resource is placed
 * at position i but never changes which unit position i represents.
 *
 * Requires all three candidate lists to be non-empty — guaranteed by the loader
 * solvability check before the GA starts.
 *
 * O(S) to build the available-slot subset (S = slotCandidates.length),
 * plus O(1) for the three randomFrom draws.
 */
export function mutateSingleGene(
  gene:       Gene,
  unit:       SchedulableUnit,
  maps:       SchedulerMaps,
  occupancy:  LocalOccupancy,
): Gene {
  const facultyCandidates = maps.qualifiedFaculty.get(unit.courseId)    ?? [];
  const roomCandidates    = maps.roomCandidates.get(unit.id)             ?? [];
  const allSlotCandidates = maps.slotsByDuration.get(unit.durationMins)  ?? [];

  // Same shift-compatibility filter as findBestPlacement — without this,
  // mutation could move a correctly-placed EVENING section's gene into a
  // morning window even after construction/repair got it right, exactly
  // the same "operation introduces a problem nothing downstream catches"
  // shape as the mutation-after-repair fix applied earlier this session.
  const unitSection    = maps.sectionById.get(unit.sectionId);
  const slotCandidates = unitSection
    ? allSlotCandidates.filter((w) => isWindowCompatibleWithShift(w, unitSection.shift))
    : allSlotCandidates;

  const facultyId = randomFrom(facultyCandidates);
  const roomId    = randomFrom(roomCandidates);

  // Three-tier fallback, from most to least constrained — never worse than
  // the previous availability-only filter, since tier 2 below is exactly
  // that filter unchanged:
  //   1. Available for this faculty AND free of faculty/room/section
  //      conflicts against every other gene currently in the chromosome
  //      (occupancy is built by the caller excluding genes mutating this
  //      pass — see mutateChromosome) AND does not push the faculty over
  //      their hard maxWeeklyHours cap.
  //   2. Available for this faculty (previous behaviour, unchanged).
  //   3. Full candidate pool (previous last-resort fallback, unchanged).
  const conflictFreeSlots = slotCandidates.filter((window) =>
    isFacultyAvailable(facultyId, window.atomicSlotIds, maps.facultyAvailabilityMap) &&
    !window.atomicSlotIds.some((id) => occupancy.facultySlots.get(facultyId)?.has(id)) &&
    !window.atomicSlotIds.some((id) => occupancy.roomSlots.get(roomId)?.has(id)) &&
    !window.atomicSlotIds.some((id) => occupancy.sectionSlots.get(unit.sectionId)?.has(id)) &&
    !(unit.respectsFacultyPolicy && wouldExceedWorkload(facultyId, unit.durationMins, occupancy.facultyMinutes, maps.effectiveWorkload)),
  );
  const availableSlots = slotCandidates.filter(
    (window) => isFacultyAvailable(facultyId, window.atomicSlotIds, maps.facultyAvailabilityMap),
  );
  const slotPool =
    conflictFreeSlots.length > 0 ? conflictFreeSlots :
    availableSlots.length    > 0 ? availableSlots    :
    slotCandidates;
  const slotId = randomFrom(slotPool).atomicSlotIds[0];

  return {
    unitId:    gene.unitId,                        // ← never changes
    facultyId,
    roomId,
    slotId,
  };
}

// ── Chromosome mutation ───────────────────────────────────────────────────────

/**
 * Apply per-gene mutation to a chromosome and return a new chromosome.
 *
 * For each position i, independently decides (with probability mutationRate)
 * whether to replace the gene by calling mutateSingleGene. Positions not
 * selected for mutation carry the same Gene object reference as the parent
 * chromosome — Gene objects are immutable by convention so this is safe.
 *
 * The input chromosome is never modified. The returned array is always a
 * new allocation of length === chromosome.length.
 *
 * units[i] is the SchedulableUnit for chromosome[i], established by the
 * position invariant. The caller is responsible for passing input.units
 * as the units parameter to preserve this alignment.
 *
 * O(N) where N = chromosome length.
 */
export function mutateChromosome(
  chromosome:   Chromosome,
  units:        readonly SchedulableUnit[],
  maps:         SchedulerMaps,
  mutationRate: number,
): Chromosome {
  // Decide which genes mutate first — needed before building occupancy,
  // since a mutating gene's own current placement must not count as
  // "occupied" against itself (it's about to be replaced).
  const willMutate = chromosome.map(() => withProbability(mutationRate));

  // Occupancy from every gene NOT mutating this pass — same LocalOccupancy
  // shape findBestPlacement/commitPlacement already use, reused here rather
  // than a new structure. Built once, in one pass; genes that mutate
  // simultaneously in this same call don't see each other's new placement
  // (see the file-level note on this operator's guarantees).
  const occupancy = emptyLocalOccupancy();
  chromosome.forEach((gene, i) => {
    if (willMutate[i]) return; // excluded — about to be replaced
    const unit = units[i];
    const atomicSlotIds = resolveAtomicSlots(gene.slotId, unit.durationMins, maps);
    for (const atomicId of atomicSlotIds) {
      addToSet(occupancy.facultySlots, gene.facultyId, atomicId);
      addToSet(occupancy.roomSlots,    gene.roomId,    atomicId);
      addToSet(occupancy.sectionSlots, unit.sectionId, atomicId);
    }
    if (unit.respectsFacultyPolicy) {
      addToMinutes(occupancy.facultyMinutes, gene.facultyId, unit.durationMins);
    }
  });

  return chromosome.map((gene, i) =>
    willMutate[i] ? mutateSingleGene(gene, units[i], maps, occupancy) : gene,
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// Phase 17C-3 — Evolution Loop
// ═══════════════════════════════════════════════════════════════════════════════
//
// Immutability contract for this section:
//   - createInitialPopulation: RNG side effect only; returns new arrays.
//   - evaluatePopulation:      pure mapping over population; no modifications.
//   - applyElitism:            returns DEEP COPIES — new Chromosome arrays with
//                              new Gene objects ({ ...gene } spread). Defensive
//                              against any future in-place modification.
//   - evolveOneGeneration:     pure; all chromosomes in the returned Population
//                              are newly allocated (elitism deep-copied,
//                              crossover-produced, or shallow-cloned from parent
//                              then mutated into a new array by mutateChromosome).
//   - runGA:                   stateful; all other state is local.
//
// Seeded RNG:
//   Reproducible runs via "GA:seed=N" in SchedulerInput.algorithm are deferred
//   to Phase 17E. They require changes to utils.ts (adding a module-level RNG
//   override) which is currently frozen. The algorithm string is parsed in runGA
//   but seed functionality is not yet active.

/** Diversified-greedy mutation rate: midpoint of the approved 15–20% range. */
const DIVERSIFICATION_RATE = 0.175;

// ── Initial population ────────────────────────────────────────────────────────

/**
 * Build one diversified-greedy chromosome: a greedy chromosome with
 * approximately DIVERSIFICATION_RATE of its genes randomly resampled.
 *
 * Starts from a fully valid greedy placement and introduces variation by
 * mutating a subset of genes at a higher rate than the standard mutation rate.
 * This preserves domain-valid structure (no impossible genes) while ensuring
 * the initial population explores a wider neighbourhood of the search space.
 *
 * Pure except for RNG side effect.
 * O(U) where U = units.length.
 */
function createDiversifiedChromosome(input: SchedulerInput): Chromosome {
  const greedy = createGreedyChromosome(input);
  return mutateChromosome(greedy, input.units, input.maps, DIVERSIFICATION_RATE);
}

/**
 * Build the initial population of populationSize chromosomes.
 *
 * Composition (approved RFC adjustment):
 *   80% greedy chromosomes      — near-valid placements via the greedy algorithm
 *   20% diversified-greedy      — greedy + 17.5% gene resample for diversity
 *
 * All chromosomes are domain-valid (correct faculty expertise, room type/capacity,
 * slot duration). The diversified chromosomes may have more hard conflicts than
 * pure greedy ones, but both start from a structured baseline rather than random
 * placements, preserving average population quality while maintaining diversity.
 *
 * Each greedy chromosome uses a freshly shuffled candidate ordering, so all 30
 * greedy chromosomes are distinct even without diversification.
 *
 * Pure except for RNG side effect.
 * O(P × U × min(maxPlacementAttempts, F×R×S)) where P = populationSize.
 */
export function createInitialPopulation(input: SchedulerInput): Population {
  const { populationSize } = SCHEDULER_CONFIG;
  const greedyCount      = Math.floor(populationSize * 0.8);
  const diversifiedCount = populationSize - greedyCount;

  const population: Population = [];

  for (let i = 0; i < greedyCount; i++) {
    population.push(createGreedyChromosome(input));
  }

  for (let i = 0; i < diversifiedCount; i++) {
    population.push(createDiversifiedChromosome(input));
  }


  return population;
}

// ── Population evaluation ─────────────────────────────────────────────────────

/**
 * Evaluate every chromosome in the population and return a parallel array of
 * FitnessResult objects.
 *
 * Always uses detailed=false — the evolution loop only needs numeric scores.
 * detailed=true is reserved for the final winning chromosome in runGA.
 *
 * Returns a new FitnessResult[] of the same length as population.
 * Neither the population nor the input is modified.
 *
 * O(P × U) where P = populationSize, U = units.length.
 */
export function evaluatePopulation(
  population: Population,
  input:      SchedulerInput,
): FitnessResult[] {
  return population.map(
    (chromosome) => evaluateFitness(chromosome, input, input.maps.unitMap),
  );
}

// ── Elitism ────────────────────────────────────────────────────────────────────

/**
 * Deep-copy the top elitismCount chromosomes from the population.
 *
 * "Deep copy" means:
 *   1. A new Chromosome array (new reference).
 *   2. Each Gene inside is spread into a new object: { ...gene }.
 *      Gene has only primitive fields (four numbers), so spread is a complete copy
 *      with no shared references.
 *
 * Deep copying is required because elites are inserted into the next generation's
 * population array. If Gene objects were shared between generations, a future
 * in-place modification (even an accidental one) to one generation's data could
 * corrupt an elite chromosome silently.
 *
 * Selection: build a sorted index array by score ascending, take the first
 * elitismCount indices. Sorting indices rather than the population itself avoids
 * reordering the original population array.
 *
 * Pure. O(P log P) for the sort; O(elitismCount × U) for the deep copies.
 */
export function applyElitism(
  population: Population,
  fitnesses:  FitnessResult[],
): Chromosome[] {
  const { elitismCount } = SCHEDULER_CONFIG;

  // Build [index, score] pairs sorted by score ascending.
  const indexed = fitnesses
    .map((f, i) => ({ i, score: f.score }))
    .sort((a, b) => a.score - b.score);

  return indexed.slice(0, elitismCount).map(({ i }) =>
    population[i].map((gene) => ({ ...gene })),  // deep copy: new array + new Gene objects
  );
}

// ── One generation ─────────────────────────────────────────────────────────────

/**
 * Produce the next generation's population from the current one.
 *
 * Steps:
 *   1. Preserve the top elitismCount chromosomes via deep copy (applyElitism).
 *   2. Fill the remaining (populationSize - elitismCount) slots by:
 *      a. Tournament-selecting two parents.
 *      b. Applying crossover with probability crossoverRate to produce one offspring;
 *         if crossover is skipped, shallow-clone parentA ([...parentA]) so the
 *         offspring is a new array independent of any population member.
 *      c. Applying per-gene mutation to the offspring.
 *   3. Return [...elites, ...offspring] as the new population.
 *
 * Invariants maintained:
 *   - Every returned chromosome has length === input.units.length.
 *   - Position invariant holds: chromosome[i].unitId === input.units[i].id.
 *     Crossover preserves it (proof in Phase 17C-2 review).
 *     Shallow clone preserves it (same Gene objects, no unitId change).
 *     mutateChromosome preserves it (mutateSingleGene never changes unitId).
 *   - No input chromosome is modified in place.
 *
 * Pure. O(P × U).
 */

// ── Repair Operator ─────────────────────────────────────────────────────────────
/**
 * Detects and repairs FACULTY_DOUBLE_BOOKING, ROOM_DOUBLE_BOOKING, and
 * SECTION_DOUBLE_BOOKING conflicts in a chromosome — intended to run
 * immediately after crossover, before mutation. Crossover has no
 * occupancy-awareness (singlePointCrossover is a pure array splice) and can
 * combine two individually conflict-free parents into a conflicting child —
 * a gene from parent A's prefix and a gene from parent B's suffix can end up
 * sharing a faculty+slot, room+slot, or section+slot that existed in
 * neither parent alone.
 *
 * Reuses existing detection (checkDoubleBookings, already used by fitness
 * evaluation) and existing placement logic (findBestPlacement /
 * commitPlacement, the same functions createGreedyChromosome uses to build
 * a chromosome from scratch) rather than introducing any new scheduling
 * logic — only the entry point (which genes need re-placing) is new.
 *
 * Targeted, not a rebuild: only genes appearing in a double-booking
 * violation are touched. Every other gene — including one carrying some
 * OTHER kind of violation this function doesn't address, e.g.
 * FACULTY_UNAVAILABLE — is left completely untouched.
 *
 * Multiple conflicting genes are repaired one at a time, not all against
 * the same frozen snapshot: `occupancy` is updated by commitPlacement as
 * each repair commits, so a later repair in the same pass correctly avoids
 * colliding with an earlier repair's NEW placement, not just the original
 * pre-repair state.
 *
 * Not a 100% guarantee of zero double-bookings — see the file-level note
 * on this operator's limits: findBestPlacement returns its best-scoring
 * candidate even when no conflict-free option exists at all (a
 * mathematically forced collision, distinct from the crossover-introduced
 * kind this operator targets).
 */
export function repairChromosome(
  chromosome: Chromosome,
  input:      SchedulerInput,
): Chromosome {
  const { maps } = input;
  const unitMap  = maps.unitMap;

  const doubleBookingViolations = checkDoubleBookings(chromosome, unitMap, maps.slotById, maps.windowByStartAndDuration);
  // Workload is now a hard constraint (maxWeeklyHours may never be exceeded)
  // and gets the same repair treatment as double-booking — detected here,
  // fixed the same way, using the same occupancy-aware findBestPlacement.
  const workloadViolations = checkFacultyWorkloadExceeded(chromosome, unitMap, maps.slotById, maps.effectiveWorkload);

  const conflictingUnitIds = new Set(
    [...doubleBookingViolations, ...workloadViolations]
      .filter((v) =>
        v.violationType === V.FACULTY_DOUBLE_BOOKING ||
        v.violationType === V.ROOM_DOUBLE_BOOKING ||
        v.violationType === V.SECTION_DOUBLE_BOOKING ||
        v.violationType === V.FACULTY_WORKLOAD_EXCEEDED,
      )
      .map((v) => v.geneUnitId),
  );

  if (conflictingUnitIds.size === 0) return chromosome; // nothing to repair

  const repaired = [...chromosome]; // new array; commitPlacement writes into this, original untouched

  // Occupancy from every NON-conflicting gene only — a conflicting gene's
  // current placement is deliberately excluded here, since it's about to
  // be replaced and shouldn't count as "occupied" (or as committed hours)
  // against itself.
  const occupancy = emptyLocalOccupancy();
  for (const gene of repaired) {
    if (conflictingUnitIds.has(gene.unitId)) continue;
    const unit = unitMap.get(gene.unitId);
    if (!unit) continue;
    const atomicSlotIds = resolveAtomicSlots(gene.slotId, unit.durationMins, maps);
    for (const atomicId of atomicSlotIds) {
      addToSet(occupancy.facultySlots, gene.facultyId, atomicId);
      addToSet(occupancy.roomSlots,    gene.roomId,    atomicId);
      addToSet(occupancy.sectionSlots, unit.sectionId, atomicId);
    }
    if (unit.respectsFacultyPolicy) {
      addToMinutes(occupancy.facultyMinutes, gene.facultyId, unit.durationMins);
    }
  }

  // Re-place each conflicting unit in turn — commitPlacement updates
  // `occupancy` (including facultyMinutes) as it goes, so a workload
  // violation flagged alongside a faculty double-booking for the same
  // person is repaired consistently rather than against a stale total.
  for (const unitId of conflictingUnitIds) {
    const unit = unitMap.get(unitId);
    if (!unit) continue; // defensive — chromosome and unitMap are built from the same units, should never miss
    const placement = findBestPlacement(unit, occupancy, input);
    commitPlacement(unit, placement, repaired, occupancy, input);
  }

  return repaired;
}

export function evolveOneGeneration(
  population: Population,
  fitnesses:  FitnessResult[],
  input:      SchedulerInput,
  debugGenLabel?: number, // TEMPORARY — for debug log labeling only, see below
): Population {
  const {
    populationSize,
    elitismCount,
    crossoverRate,
    mutationRate,
  } = SCHEDULER_CONFIG;

  const elites = applyElitism(population, fitnesses).map((elite) => repairChromosome(elite, input));
  // ROOT-CAUSE FIX: elites must be repaired too. applyElitism only deep-copies
  // the top-scoring chromosomes — it never repairs them. Every OTHER chromosome
  // that enters a generation (offspring, below) goes through repairChromosome
  // after crossover. Elites were the one path that never did. If the initial
  // greedy population's construction hit findBestPlacement's iteration limit
  // for even one unit — realistic under a tight faculty/expertise pool — that
  // chromosome could still score well overall (few soft-constraint penalties)
  // and be selected as an elite. From that point on it would be deep-copied
  // generation after generation, or captured as overallBest, with its hard
  // violations completely untouched — soft violations optimize to 0 while
  // hard violations persist for the entire run, which is exactly the pattern
  // observed (0 soft violations, dozens of surviving hard violations).
  const offspring: Chromosome[] = [];
  const needed   = populationSize - elitismCount;

  for (let i = 0; i < needed; i++) {
    const parentA = tournamentSelect(population, fitnesses);
    const parentB = tournamentSelect(population, fitnesses);

    // Crossover or clone.
    // If crossover is skipped, shallow-clone parentA into a new array so the
    // offspring is always independently owned — not a reference into the
    // current population. Gene objects are immutable, so shallow clone is safe.
    let child: Chromosome = withProbability(crossoverRate)
      ? singlePointCrossover(parentA, parentB)
      : [...parentA];


    // Repair operator — fixes conflicts crossover may have introduced,
    // before mutation runs. See repairChromosome's docstring above.
    child = repairChromosome(child, input);

    // Mutation produces a new Chromosome array (mutateChromosome is pure).
    child = mutateChromosome(child, input.units, input.maps, mutationRate);

    // Repair again after mutation. mutateSingleGene's own fallback chain
    // (conflict-free candidates -> availability-only candidates -> any
    // candidate) means it can and does deliberately place a gene into a
    // slot with a known faculty/room/section/workload conflict when no
    // better option exists for that gene in isolation — by design, the
    // same "best effort, let repair clean it up" pattern construction
    // uses. Without this second repair pass, a mutation-introduced
    // conflict had no further opportunity to be resolved before this
    // chromosome was pushed into the next generation's population — the
    // same root-cause shape as the elitism fix above, just at a
    // different point in the pipeline.
    child = repairChromosome(child, input);

    offspring.push(child);
  }

  return [...elites, ...offspring];
}

// ── runGA — public entry point ─────────────────────────────────────────────────

/**
 * Run the complete genetic algorithm and return the best timetable found.
 *
 * Lifecycle:
 *   1. Parse optional seed from input.algorithm (e.g. "GA:seed=42").
 *      Seeded RNG is deferred to Phase 17E (requires utils.ts changes).
 *   2. Create the initial population (80% greedy, 20% diversified-greedy).
 *   3. Evaluate the initial population.
 *   4. Initialise overallBest from the best chromosome in generation 0.
 *   5. Evolution loop (up to maxGenerations):
 *      a. Record the generation's best score in generationBest[].
 *      b. Update overallBest if this generation produced a better chromosome.
 *         overallBest is deep-copied from the population to ensure it cannot
 *         be altered by subsequent generation operations.
 *      c. Check stagnation: if overallBest has not improved for stagnationLimit
 *         consecutive generations, exit early.
 *      d. Short-circuit: if overallBest.score === 0, the timetable is perfect.
 *      e. Evolve to the next generation.
 *   6. Re-evaluate the overall best chromosome with detailed=true to produce
 *      the complete ViolationDetail[] for writer.ts.
 *   7. Return EngineResult.
 *
 * State owned exclusively by runGA:
 *   population, fitnesses, overallBest, stagnationCounter, generationBest.
 *   Nothing is stored on module-level state.
 *
 * O(G × P × U) overall where G = generations, P = population, U = units.
 */
export function runGA(input: SchedulerInput): EngineResult {
  const {
    maxGenerations,
    stagnationLimit,
  } = SCHEDULER_CONFIG;

  // ── Initialise ─────────────────────────────────────────────────────────────

  let population  = createInitialPopulation(input).map((chromosome) => repairChromosome(chromosome, input));
  // Same root cause as the elitism fix in evolveOneGeneration: the initial
  // (generation 0) population was never repaired at all. If overallBest is
  // never surpassed by a later generation, it stays pinned to this
  // unrepaired baseline for the entire run regardless of what happens
  // afterward — repairing here closes that gap at its actual source.
  let fitnesses   = evaluatePopulation(population, input);


  // Best score and chromosome seen across all generations.
  // Deep-copied immediately so overallBest is independent of the population array.
  const initialBestIndex = argMin(fitnesses.map((f) => f.score));
  let overallBestChromosome: Chromosome = population[initialBestIndex].map((g) => ({ ...g }));
  let overallBestFitness:   FitnessResult = fitnesses[initialBestIndex];

  const generationBest: number[] = [];
  let stagnationCounter = 0;
  let generationCount   = 0;

  // ── Evolution loop ─────────────────────────────────────────────────────────

  for (let gen = 0; gen < maxGenerations; gen++) {
    generationCount = gen + 1;

    // Find the best score in this generation's evaluated population.
    const genBestIndex = argMin(fitnesses.map((f) => f.score));
    const genBestScore = fitnesses[genBestIndex].score;
    generationBest.push(genBestScore);

    // Update overallBest if this generation improved on it.
    if (genBestScore < overallBestFitness.score) {
      // Deep-copy the best chromosome from the population so overallBest
      // remains valid even after the population is replaced in the next generation.
      overallBestChromosome = population[genBestIndex].map((g) => ({ ...g }));
      overallBestFitness    = fitnesses[genBestIndex];
      stagnationCounter     = 0;
    } else {
      stagnationCounter++;
    }

    // Early stopping: perfect timetable or stagnation.
    if (overallBestFitness.score === 0) break;
    if (stagnationCounter >= stagnationLimit) break;

    // Evolve to the next generation.
    population = evolveOneGeneration(population, fitnesses, input, gen + 1);
    fitnesses  = evaluatePopulation(population, input);

  }

  // ── Final detailed evaluation ───────────────────────────────────────────────
  // Re-evaluate the overall best chromosome with detailed=true so writer.ts
  // receives a complete ViolationDetail[] for ConstraintViolation persistence.
  // This is the only evaluateFitness call in the engine with detailed=true.

  const bestFitness = evaluateFitness(
    overallBestChromosome,
    input,
    input.maps.unitMap,
    true,   // detailed
  );

  return {
    bestChromosome:  overallBestChromosome,
    bestFitness,
    generationCount,
    generationBest,
  };
}