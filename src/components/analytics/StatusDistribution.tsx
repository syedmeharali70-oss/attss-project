"use client";

/**
 * src/components/analytics/StatusDistribution.tsx
 *
 * Compact pill-row showing session counts per status.
 * Zero-count statuses are displayed faded so the admin sees all five
 * possible states regardless of the current filter window.
 * Colours match the STATUS_COLORS convention from scheduling_sessions_page.tsx.
 */

import React from "react";

export type StatusCounts = {
  pending:   number;
  running:   number;
  completed: number;
  failed:    number;
  published: number;
};

interface Props {
  counts: StatusCounts;
}

const STATUS_CONFIG: {
  key:   keyof StatusCounts;
  label: string;
  pill:  string;        // Tailwind classes for a non-zero pill
  dim:   string;        // Tailwind classes when count is zero (faded)
}[] = [
  { key: 'completed', label: 'Completed', pill: 'bg-emerald-50 text-emerald-700 border-emerald-100', dim: 'bg-gray-50 text-gray-300 border-gray-100' },
  { key: 'published', label: 'Published', pill: 'bg-purple-50  text-purple-700  border-purple-100',  dim: 'bg-gray-50 text-gray-300 border-gray-100' },
  { key: 'failed',    label: 'Failed',    pill: 'bg-red-50    text-red-600    border-red-100',      dim: 'bg-gray-50 text-gray-300 border-gray-100' },
  { key: 'running',   label: 'Running',   pill: 'bg-blue-50   text-blue-600   border-blue-100',     dim: 'bg-gray-50 text-gray-300 border-gray-100' },
  { key: 'pending',   label: 'Pending',   pill: 'bg-gray-100  text-gray-600   border-gray-200',     dim: 'bg-gray-50 text-gray-300 border-gray-100' },
];

export default function StatusDistribution({ counts }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide">
        By status
      </span>
      {STATUS_CONFIG.map(({ key, label, pill, dim }) => {
        const count = counts[key];
        const style = count > 0 ? pill : dim;
        return (
          <span
            key={key}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border
                        text-[11px] font-semibold transition-colors ${style}`}
          >
            {label}
            <span className="font-bold">{count}</span>
          </span>
        );
      })}
    </div>
  );
}