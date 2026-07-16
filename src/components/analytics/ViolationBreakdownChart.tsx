"use client";

/**
 * src/components/analytics/ViolationBreakdownChart.tsx
 *
 * Horizontal bar chart showing the top violated constraint types across
 * the current filter window. Data comes from `topViolationTypes` in the
 * Phase 24A API response — no additional fetch needed.
 *
 * Design decisions:
 *   - Horizontal bars because violation type labels can be long; they sit
 *     on the Y-axis where there is more room than on the X-axis.
 *   - Hard violations → #EF4444 (red), soft → #F59E0B (amber).
 *     Matches the colours used in violations_page.tsx and SessionDetailDrawer.
 *   - Y-axis labels are truncated to 28 characters with "…" to prevent
 *     overflow; the full name is available via the tooltip.
 *   - Up to 10 bars are shown (the API already limits the dataset to 10).
 *   - The chart is responsive via ResponsiveContainer.
 *   - A context-aware empty state distinguishes "no published sessions in
 *     this window" from "published sessions exist but had no violations".
 */

import React  from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
}              from "recharts";
import type { TooltipContentProps } from "recharts";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ViolationTypeRow {
  violationType: string;
  severity:      string;
  count:         number;
}

interface Props {
  rows:             ViolationTypeRow[];
  hasPublished:     boolean;   // true when at least one published session exists
}

// ── Constants ─────────────────────────────────────────────────────────────────

const HARD_COLOR = "#EF4444";
const SOFT_COLOR = "#F59E0B";
const MAX_LABEL  = 28;

function truncateLabel(label: string): string {
  return label.length > MAX_LABEL ? `${label.slice(0, MAX_LABEL)}…` : label;
}

// ── Custom tooltip ────────────────────────────────────────────────────────────

function ViolationTooltip({ active, payload }: TooltipContentProps) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload as ViolationTypeRow;
  return (
    <div className="bg-white border border-gray-100 rounded-xl shadow-lg px-3 py-2
                    max-w-[260px]">
      {/* Full (un-truncated) type name */}
      <p className="text-[11px] font-semibold text-gray-800 break-words leading-snug">
        {row.violationType}
      </p>
      <div className="flex items-center gap-2 mt-1">
        <span
          className="inline-block w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: row.severity.toLowerCase() === "hard" ? HARD_COLOR : SOFT_COLOR }}
        />
        <span className="text-[11px] text-gray-500 capitalize">{row.severity}</span>
        <span className="text-[12px] font-bold text-gray-900 ml-auto">{row.count}</span>
      </div>
    </div>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function ViolationBreakdownChart({ rows, hasPublished }: Props) {

  // ── Defensive sort ─────────────────────────────────────────────────────────────
  // The API delivers rows pre-sorted by count desc, but we re-sort defensively
  // so the chart order is always correct even if the API contract changes.
  // slice() creates a copy — we never mutate the prop.
  const sortedRows = rows.slice().sort((a, b) => b.count - a.count);

  // ── Empty states ─────────────────────────────────────────────────────────────
  if (rows.length === 0) {
    return (
      <div className="flex items-center justify-center h-32
                      bg-gray-50/70 rounded-xl border border-gray-100">
        <p className="text-[11px] text-gray-400 text-center px-4">
          {hasPublished
            ? "No constraint violations recorded for the published sessions in this window."
            : "Violation breakdown is available after a timetable is published."}
        </p>
      </div>
    );
  }

  // Recharts BarChart with layout="vertical" renders horizontal bars.
  // The data is ordered by count desc (by the API), so the longest bar
  // is always at the top.
  return (
    <div role="img" aria-label="Horizontal bar chart showing top violated constraint types">
      <ResponsiveContainer width="100%" height={Math.max(sortedRows.length * 36, 80)}>
      <BarChart
        data={sortedRows}
        layout="vertical"
        margin={{ top: 0, right: 24, bottom: 0, left: 8 }}
        barCategoryGap="30%"
      >
        <CartesianGrid horizontal={false} stroke="#F3F4F6" />

        {/* X-axis: count values */}
        <XAxis
          type="number"
          tick={{ fontSize: 10, fill: "#9CA3AF" }}
          axisLine={false}
          tickLine={false}
          allowDecimals={false}
        />

        {/* Y-axis: violation type labels (truncated) */}
        <YAxis
          type="category"
          dataKey="violationType"
          width={170}
          tick={{ fontSize: 10, fill: "#6B7280" }}
          axisLine={false}
          tickLine={false}
          tickFormatter={truncateLabel}
        />

        <Tooltip content={ViolationTooltip} cursor={{ fill: "#F9FAFB" }} />

        <Bar dataKey="count" radius={[0, 4, 4, 0]} maxBarSize={20}>
          {sortedRows.map((row, i) => (
            <Cell
              key={`${row.violationType}-${row.severity}-${i}`}
              fill={row.severity.toLowerCase() === "hard" ? HARD_COLOR : SOFT_COLOR}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
    </div>
  );
}