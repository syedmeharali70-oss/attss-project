"use client";

/**
 * src/components/analytics/AnalyticsFilters.tsx
 *
 * Filter bar for the analytics dashboard.
 * Controlled component — the parent owns filter state and URL persistence.
 *
 * Provides:
 *   - Preset buttons: Last 7 / 30 / 90 days / All time
 *   - Custom date range: from + to datetime-local inputs
 *   - Term selector: built from the unique terms in the current sessions data
 */

import React from "react";
import { Filter, RotateCcw } from "lucide-react";
import { isoToLocal, localToISO } from "@/lib/analyticsDateHelpers";

export interface AnalyticsFilterState {
  termId: string;   // "" = all terms
  preset: string;   // "" | "7d" | "30d" | "90d"
  from:   string;   // datetime-local string ("YYYY-MM-DDTHH:mm") or ""
  to:     string;   // datetime-local string or ""
}

export const EMPTY_ANALYTICS_FILTERS: AnalyticsFilterState = {
  termId: "",
  preset: "",
  from:   "",
  to:     "",
};

interface TermOption {
  termId: number;
  label:  string;
}

interface Props {
  filters:    AnalyticsFilterState;
  termOptions: TermOption[];
  onChange:   (next: AnalyticsFilterState) => void;
  onReset:    () => void;
  isActive:   boolean;
}

const PRESETS = [
  { value: "7d",  label: "Last 7 days"  },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
];

export default function AnalyticsFilters({
  filters, termOptions, onChange, onReset, isActive,
}: Props) {

  function set<K extends keyof AnalyticsFilterState>(
    key: K, value: AnalyticsFilterState[K],
  ) {
    // Selecting a preset clears custom date range; clearing a preset keeps it.
    if (key === "preset" && value !== "") {
      onChange({ ...filters, preset: value, from: "", to: "" });
    } else {
      // Choosing a custom date clears the preset.
      const next = { ...filters, [key]: value };
      if (key === "from" || key === "to") next.preset = "";
      onChange(next);
    }
  }

  return (
    <div className="bg-white rounded-xl border border-gray-100
                    shadow-[0_2px_8px_rgba(0,0,0,0.02)] p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Filter size={13} className="text-gray-400" />
          <span className="text-[12px] font-semibold text-gray-600">Filters</span>
        </div>
        {isActive && (
          <button
            onClick={onReset}
            className="flex items-center gap-1 text-[11px] font-medium text-gray-400
                       hover:text-gray-600 transition-colors"
          >
            <RotateCcw size={11} />
            Reset
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        {/* Preset buttons */}
        <div>
          <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1.5">
            Quick range
          </p>
          <div className="flex gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.value}
                onClick={() => set("preset", filters.preset === p.value ? "" : p.value)}
                className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold transition-all ${
                  filters.preset === p.value
                    ? "bg-[#3B96FF] text-white border-[#3B96FF]"
                    : "bg-white text-gray-500 border-gray-200 hover:border-[#3B96FF]/40"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Custom date range */}
        <div>
          <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1.5">
            From
          </p>
          <input
            type="datetime-local"
            value={filters.from}
            onChange={(e) => set("from", e.target.value)}
            className="px-2.5 py-2 text-[12px] border border-gray-200 rounded-lg
                       focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30 focus:border-[#3B96FF]
                       text-gray-700"
          />
        </div>
        <div>
          <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1.5">
            To
          </p>
          <input
            type="datetime-local"
            value={filters.to}
            onChange={(e) => set("to", e.target.value)}
            className="px-2.5 py-2 text-[12px] border border-gray-200 rounded-lg
                       focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30 focus:border-[#3B96FF]
                       text-gray-700"
          />
        </div>

        {/* Term selector */}
        {termOptions.length > 1 && (
          <div>
            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1.5">
              Term
            </p>
            <select
              value={filters.termId}
              onChange={(e) => set("termId", e.target.value)}
              className="px-2.5 py-2 text-[12px] border border-gray-200 rounded-lg
                         focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30 focus:border-[#3B96FF]
                         text-gray-700 bg-white"
            >
              <option value="">All terms</option>
              {termOptions.map((t) => (
                <option key={t.termId} value={String(t.termId)}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </div>
  );
}