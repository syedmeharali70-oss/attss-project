"use client";

/**
 * src/components/timetable-result/ConvergenceChart.tsx
 *
 * Renders the best-fitness-per-generation curve from TimetableStaging data,
 * giving administrators a visual record of how the GA converged during the
 * last scheduler run.
 *
 * ── Design decisions ─────────────────────────────────────────────────────────
 * • LINEAR Y-axis (not logarithmic). Log scale is analytically correct for
 *   multi-order-magnitude fitness values but is unintuitive for non-technical
 *   administrators. A linear axis with human-readable tick labels (400M, 2K, 0)
 *   communicates the story clearly: a steep early drop as hard violations are
 *   resolved, followed by gradual refinement of soft constraints.
 * • Y-axis tick formatter: values ≥ 1M → "nnn.nM", ≥ 1K → "nnnK", else raw.
 * • A green reference line at y=0 labelled "Perfect" shows the ideal endpoint.
 * • Tooltip displays both the generation number and the exact raw fitness value,
 *   so the admin can see precise numbers on hover without the chart axis needing
 *   to show them.
 * • Empty state rendered when generations array is empty — covers sessions that
 *   have not been run, were run before staging was implemented, or where the
 *   optional staging fetch failed.
 *
 * ── Props ────────────────────────────────────────────────────────────────────
 * generations: array from GET /api/timetable-staging — one point per generation,
 *              ordered ascending by generation number, with bestFitness: number | null.
 */

import React from "react";
import { formatFitness } from "@/lib/formatFitness";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
} from "recharts";
import type { TooltipContentProps } from "recharts";
import { TrendingDown } from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────

interface Generation {
  generation:  number;
  bestFitness: number | null;
}

interface ConvergenceChartProps {
  generations: Generation[];
}


// ── Tooltip ───────────────────────────────────────────────────────────────────

function CustomTooltip({ active, payload, label }: TooltipContentProps) {
  if (!active || !payload || payload.length === 0) return null;
  // payload[0].value is typed as ValueType (number | string | ...) by Recharts.
  // At runtime it is always number | null for our bestFitness dataKey, so we
  // assert to number | undefined to satisfy formatFitness and the === 0 check.
  const raw = payload[0].value as number | undefined;

  return (
    <div className="bg-gray-900 text-white text-[11px] rounded-xl px-3 py-2 shadow-lg">
      <p className="font-bold text-gray-400 mb-0.5 text-[10px] uppercase tracking-wider">
        Generation {label}
      </p>
      <p className="font-bold">
        {raw != null ? (
          <>
            {formatFitness(raw)}
            {raw === 0 && (
              <span className="ml-1.5 text-emerald-400">— Perfect</span>
            )}
          </>
        ) : (
          <span className="text-gray-400">No data</span>
        )}
      </p>
      {raw != null && raw > 0 && (
        <p className="text-gray-400 mt-0.5">{raw.toLocaleString()} raw</p>
      )}
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

export default function ConvergenceChart({ generations }: ConvergenceChartProps) {
  // Determine whether we have at least one non-null data point to chart.
  const hasData = generations.some((g) => g.bestFitness !== null);

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] p-6">

      {/* Section header */}
      <div className="flex items-center gap-2.5 mb-5">
        <div className="p-2 bg-[#E6F2FF] rounded-lg text-[#3B96FF]">
          <TrendingDown size={16} />
        </div>
        <div>
          <h3 className="text-[14px] font-bold text-gray-950">Convergence</h3>
          <p className="text-[11px] text-gray-400 font-medium">
            {hasData
              ? `Best fitness over ${generations.length} generation${generations.length !== 1 ? "s" : ""}`
              : "Fitness progression during scheduling run"}
          </p>
        </div>
      </div>

      {/* Chart or empty state */}
      {!hasData ? (
        <div className="flex items-center justify-center h-[280px] border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
          <div className="text-center">
            <TrendingDown size={28} className="mx-auto mb-2 text-gray-200" />
            <p className="text-[13px] font-bold text-gray-400 mb-1">No convergence data</p>
            <p className="text-[11px] text-gray-400">
              Run the scheduler to generate convergence data for this session.
            </p>
          </div>
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={280}>
          <LineChart
            data={generations}
            margin={{ top: 8, right: 16, bottom: 4, left: 12 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />

            {/* X-axis: generation number */}
            <XAxis
              dataKey="generation"
              tick={{ fontSize: 11, fill: "#94a3b8", fontWeight: 600 }}
              tickLine={false}
              axisLine={{ stroke: "#e2e8f0" }}
              label={{
                value: "Generation",
                position: "insideBottom",
                offset: -2,
                fontSize: 11,
                fill: "#94a3b8",
                fontWeight: 600,
              }}
            />

            {/* Y-axis: fitness score, linear scale with human-readable labels */}
            <YAxis
              tickFormatter={formatFitness}
              tick={{ fontSize: 11, fill: "#94a3b8", fontWeight: 600 }}
              tickLine={false}
              axisLine={false}
              width={52}
            />

            {/* Tooltip */}
            <Tooltip
              content={CustomTooltip}
              cursor={{ stroke: "#3B96FF", strokeWidth: 1, strokeDasharray: "4 2" }}
            />

            {/* Perfect schedule reference line at y=0 */}
            <ReferenceLine
              y={0}
              stroke="#22c55e"
              strokeDasharray="4 2"
              strokeWidth={1.5}
              label={{
                value: "Perfect",
                position: "insideTopRight",
                fontSize: 10,
                fill: "#22c55e",
                fontWeight: 700,
              }}
            />

            {/* Fitness curve */}
            <Line
              type="monotone"
              dataKey="bestFitness"
              stroke="#3B96FF"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, stroke: "#3B96FF", strokeWidth: 2, fill: "#fff" }}
              connectNulls={false}
            />
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}