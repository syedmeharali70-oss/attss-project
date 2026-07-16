"use client";

/**
 * src/components/audit-log/AuditLogFilters.tsx
 *
 * Filter bar for the Audit Log page.
 * Controlled component — the parent owns filter state and URL persistence.
 */

import React from "react";
import { Filter, RotateCcw } from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface AuditFilters {
  termId:      string;
  sessionId:   string;
  entityType:  string;
  action:      string;
  performedBy: string;
  from:        string;
  to:          string;
}

export const EMPTY_FILTERS: AuditFilters = {
  termId:      "",
  sessionId:   "",
  entityType:  "",
  action:      "",
  performedBy: "",
  from:        "",
  to:          "",
};

interface Props {
  filters:    AuditFilters;
  onChange:   (next: AuditFilters) => void;
  onReset:    () => void;
  isActive:   boolean; // true when any filter differs from EMPTY_FILTERS
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const ENTITY_OPTIONS = [
  { value: "",                      label: "All entity types"     },
  { value: "timetable_entry",       label: "Timetable Entry"      },
  { value: "scheduling_session",    label: "Scheduling Session"   },
  { value: "published_timetable",   label: "Published Timetable"  },
  { value: "timetable_version",     label: "Timetable Version"    },
];

const ACTION_OPTIONS = [
  { value: "",                label: "All actions"     },
  { value: "manual_edit",     label: "Manual Edit"     },
  { value: "swap",            label: "Swap"            },
  { value: "rollback",        label: "Rollback"        },
  { value: "session_run",     label: "Session Run"     },
  { value: "publish",         label: "Publish"         },
  { value: "clone",           label: "Clone"           },
  { value: "version_created", label: "Version Saved"   },
];

function set(
  filters: AuditFilters,
  key: keyof AuditFilters,
  value: string,
): AuditFilters {
  return { ...filters, [key]: value };
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function AuditLogFilters({ filters, onChange, onReset, isActive }: Props) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 p-4
                    shadow-[0_2px_8px_rgba(0,0,0,0.02)]">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Filter size={14} className="text-gray-400" />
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

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {/* Entity type */}
        <div>
          <label className="block text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">
            Entity Type
          </label>
          <select
            value={filters.entityType}
            onChange={(e) => onChange(set(filters, "entityType", e.target.value))}
            className="w-full px-2.5 py-2 text-[12px] border border-gray-200 rounded-lg
                       focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30 focus:border-[#3B96FF]
                       text-gray-700 bg-white"
          >
            {ENTITY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        {/* Action */}
        <div>
          <label className="block text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">
            Action
          </label>
          <select
            value={filters.action}
            onChange={(e) => onChange(set(filters, "action", e.target.value))}
            className="w-full px-2.5 py-2 text-[12px] border border-gray-200 rounded-lg
                       focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30 focus:border-[#3B96FF]
                       text-gray-700 bg-white"
          >
            {ACTION_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        {/* Term ID */}
        <div>
          <label className="block text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">
            Term ID
          </label>
          <input
            type="number"
            min={1}
            value={filters.termId}
            onChange={(e) => onChange(set(filters, "termId", e.target.value))}
            placeholder="e.g. 3"
            className="w-full px-2.5 py-2 text-[12px] border border-gray-200 rounded-lg
                       focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30 focus:border-[#3B96FF]
                       placeholder:text-gray-300 text-gray-700"
          />
        </div>

        {/* Performed by (User ID) */}
        <div>
          <label className="block text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">
            Performed By (User ID)
          </label>
          <input
            type="number"
            min={1}
            value={filters.performedBy}
            onChange={(e) => onChange(set(filters, "performedBy", e.target.value))}
            placeholder="e.g. 1"
            className="w-full px-2.5 py-2 text-[12px] border border-gray-200 rounded-lg
                       focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30 focus:border-[#3B96FF]
                       placeholder:text-gray-300 text-gray-700"
          />
        </div>

        {/* Session ID */}
        <div>
          <label className="block text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">
            Session ID
          </label>
          <input
            type="number"
            min={1}
            value={filters.sessionId}
            onChange={(e) => onChange(set(filters, "sessionId", e.target.value))}
            placeholder="e.g. 12"
            className="w-full px-2.5 py-2 text-[12px] border border-gray-200 rounded-lg
                       focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30 focus:border-[#3B96FF]
                       placeholder:text-gray-300 text-gray-700"
          />
        </div>

        {/* From date */}
        <div>
          <label className="block text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">
            From
          </label>
          <input
            type="datetime-local"
            value={filters.from}
            onChange={(e) => onChange(set(filters, "from", e.target.value))}
            className="w-full px-2.5 py-2 text-[12px] border border-gray-200 rounded-lg
                       focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30 focus:border-[#3B96FF]
                       text-gray-700"
          />
        </div>

        {/* To date */}
        <div>
          <label className="block text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">
            To
          </label>
          <input
            type="datetime-local"
            value={filters.to}
            onChange={(e) => onChange(set(filters, "to", e.target.value))}
            className="w-full px-2.5 py-2 text-[12px] border border-gray-200 rounded-lg
                       focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30 focus:border-[#3B96FF]
                       text-gray-700"
          />
        </div>
      </div>
    </div>
  );
}