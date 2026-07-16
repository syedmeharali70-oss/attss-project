"use client";

/**
 * src/components/dashboard/DashboardSchedulerStatus.tsx
 *
 * Live scheduler status widget for the Dashboard Overview page.
 * Shows the four most recent scheduling sessions with status badges.
 * A pulsing indicator appears on sessions that are actively running.
 *
 * The STATUS_COLORS/STATUS_LABELS constants mirror those in
 * scheduling_sessions_page.tsx to keep the visual language consistent.
 */

import React   from "react";
import Link    from "next/link";
import { BrainCircuit, ArrowRight } from "lucide-react";
import type { DashboardSession } from "@/lib/dashboard/types";

// ── Badge constants (mirror scheduling_sessions_page.tsx) ─────────────────────

const STATUS_STYLES: Record<string, string> = {
  pending:   "bg-gray-50   text-gray-500  border-gray-200",
  running:   "bg-blue-50   text-blue-600  border-blue-200",
  completed: "bg-emerald-50 text-emerald-600 border-emerald-100",
  failed:    "bg-red-50    text-red-500   border-red-100",
  published: "bg-purple-50 text-purple-600 border-purple-100",
};

const STATUS_LABELS: Record<string, string> = {
  pending:   "Pending",
  running:   "Running",
  completed: "Completed",
  failed:    "Failed",
  published: "Published",
};

// ── Sub-components ────────────────────────────────────────────────────────────

function RunningPulse() {
  return (
    <span className="relative flex h-2 w-2 shrink-0">
      <span
        className="animate-ping absolute inline-flex h-full w-full
                   rounded-full bg-blue-400 opacity-75"
      />
      <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500" />
    </span>
  );
}

function SessionRow({ session }: { session: DashboardSession }) {
  return (
    <div
      className="flex items-center justify-between py-2 px-3 rounded-lg
                 bg-gray-50/60 border border-gray-100"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {session.status === "running" && <RunningPulse />}
        <span className="text-[12px] font-medium text-gray-700 truncate">
          {session.term?.label ?? `Session #${session.sessionId}`}
        </span>
        <span className="text-[11px] text-gray-400 hidden sm:inline truncate">
          · {session.algorithm}
        </span>
      </div>
      <span
        className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border shrink-0
                    ${STATUS_STYLES[session.status] ?? STATUS_STYLES.pending}`}
      >
        {STATUS_LABELS[session.status] ?? session.status}
      </span>
    </div>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────

interface Props {
  sessions: DashboardSession[];
  loading:  boolean;
}

const PREVIEW_COUNT = 4;

export default function DashboardSchedulerStatus({ sessions, loading }: Props) {
  return (
    <div className="bg-white rounded-xl border border-gray-100
                    shadow-[0_2px_8px_rgba(0,0,0,0.02)]">
      {/* Header */}
      <div className="flex items-center justify-between px-5 pt-4 pb-3
                      border-b border-gray-50">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg flex items-center justify-center
                          bg-blue-50">
            <BrainCircuit size={14} className="text-blue-600" />
          </div>
          <h2 className="text-[13px] font-bold text-gray-800">Scheduler Status</h2>
        </div>
        <Link
          href="/scheduling-sessions"
          className="text-[11px] font-semibold text-[#3B96FF] hover:underline
                     flex items-center gap-1"
        >
          All sessions <ArrowRight size={11} />
        </Link>
      </div>

      {/* Body */}
      <div className="p-5">
        {loading && (
          <div className="space-y-2 animate-pulse">
            <div className="h-10 bg-gray-100 rounded-lg" />
            <div className="h-10 bg-gray-100 rounded-lg w-3/4" />
          </div>
        )}

        {!loading && sessions.length === 0 && (
          <p className="text-[12px] text-gray-400 text-center py-4">
            No scheduling sessions yet. Create one to get started.
          </p>
        )}

        {!loading && sessions.length > 0 && (
          <div className="space-y-2">
            {sessions.slice(0, PREVIEW_COUNT).map((s) => (
              <SessionRow key={s.sessionId} session={s} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}