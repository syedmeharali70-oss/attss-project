/**
 * src/lib/formatFitness.ts
 *
 * Shared utility for formatting GA fitness scores as human-readable strings.
 *
 * Fitness values span several orders of magnitude (0 to ~800,000,000).
 * These helpers produce compact labels suitable for chart axes, tooltips,
 * and summary cards without resorting to scientific notation.
 *
 * Formatting rules:
 *   0            → "0"
 *   ≥ 1,000,000  → one decimal place + "M"  (e.g. 400,000,000 → "400.0M")
 *   ≥ 1,000      → integer + "K"            (e.g. 50,000 → "50K")
 *   < 1,000      → raw integer string       (e.g. 800 → "800")
 *   null         → "—"                      (session not yet run)
 */

/**
 * Format a non-null fitness value for display (axis ticks, tooltip).
 * Callers are responsible for ensuring the value is not null before calling.
 */
export function formatFitness(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000)     return `${(value / 1_000).toFixed(0)}K`;
  return String(value);
}

/**
 * Format a nullable fitness value for display (session summary card).
 * Returns "—" when value is null (no run has completed yet).
 */
export function formatFitnessNullable(value: number | null): string {
  if (value === null) return "—";
  return formatFitness(value);
}