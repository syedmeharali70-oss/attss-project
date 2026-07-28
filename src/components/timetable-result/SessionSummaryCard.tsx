"use client";

/**
 * src/components/timetable-result/SessionSummaryCard.tsx
 *
 * Displays the session run summary at the top of the timetable result page.
 * All data comes from the timetable-entries API response — no additional fetches.
 */

import React from "react";
import Link  from "next/link";
import {
  CheckCircle2,
  AlertTriangle,
  Clock,
  Zap,
  BookMarked,
  Loader2,
  XCircle,
  PauseCircle,
} from "lucide-react";
import { formatFitnessNullable } from "@/lib/formatFitness";

export interface SessionSummary {
  sessionId:       number;
  status:          string;
  algorithm:       string;
  fitnessScore:    number | null;
  hardViolations:  number;
  softViolations:  number;
  generationCount: number | null;
  executionTimeMs: number | null;
  validationWarningCount: number | null;
  term: {
    termId: number;
    label:  string;
  };
}

interface SessionSummaryCardProps {
  session:       SessionSummary;
  entryCount:    number;
  overrideCount: number;
  /** When provided and violations exist, renders a "Diagnose Violations" link. */
  sessionId?:    number;
  /** When provided, renders a "Publish" button for completed sessions only. */
  onPublish?:    () => void;
}

function formatMs(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000)        return `${ms}ms`;
  if (ms < 60_000)      return `${(ms / 1000).toFixed(2)}s`;
  const m = Math.floor(ms / 60_000);
  const s = ((ms % 60_000) / 1000).toFixed(0);
  return `${m}m ${s}s`;
}

const STATUS_CONFIG: Record<string, {
  label: string;
  icon:  React.ReactNode;
  badge: string;
}> = {
  pending:   { label: "Pending",   icon: <PauseCircle  size={14} />, badge: "bg-gray-50 text-gray-500 border-gray-200" },
  running:   { label: "Running",   icon: <Loader2      size={14} className="animate-spin" />, badge: "bg-blue-50 text-blue-600 border-blue-200" },
  failed:    { label: "Failed",    icon: <XCircle      size={14} />, badge: "bg-red-50 text-red-500 border-red-100" },
  completed: { label: "Completed", icon: <CheckCircle2 size={14} />, badge: "bg-emerald-50 text-emerald-600 border-emerald-100" },
  published: { label: "Published", icon: <BookMarked   size={14} />, badge: "bg-purple-50 text-purple-600 border-purple-100" },
};

export default function SessionSummaryCard({
  session,
  entryCount,
  overrideCount,
  sessionId,
  onPublish,
}: SessionSummaryCardProps) {
  const statusCfg = STATUS_CONFIG[session.status] ?? STATUS_CONFIG.pending;
  const hasData   = session.status === "completed" || session.status === "published";

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] p-6">

      {/* Top row: term + status */}
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <h2 className="text-[16px] font-bold text-gray-950">{session.term.label}</h2>
          <p className="text-[12px] text-gray-400 font-medium mt-0.5">
            Session #{session.sessionId} · {session.algorithm}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-full border ${statusCfg.badge}`}>
            {statusCfg.icon}
            {statusCfg.label}
          </span>
          {/* Publish button — only for completed sessions when callback is provided */}
          {onPublish && session.status === "completed" && (
            <button
              onClick={onPublish}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-full border bg-purple-50 text-purple-600 border-purple-200 hover:bg-purple-100 transition-colors"
            >
              <BookMarked size={12} />
              Publish
            </button>
          )}
        </div>
      </div>

      {/* Stats grid — only meaningful after a completed run */}
      {hasData ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {/* Fitness score */}
          <div className="p-4 rounded-xl border bg-[#F0F7FF] border-[#C8E0FF]">
            <div className="flex items-center gap-1.5 mb-1 text-[#3B96FF]">
              <Zap size={14} />
              <span className="text-[10px] font-bold uppercase tracking-wider">Fitness</span>
            </div>
            <p className="text-[22px] font-bold text-[#1A6FD4]">
              {formatFitnessNullable(session.fitnessScore)}
            </p>
            <p className="text-[10px] text-gray-400 font-medium mt-0.5">score</p>
          </div>

          {/* Hard violations */}
          <div className={`p-4 rounded-xl border ${session.hardViolations === 0 ? "bg-emerald-50 border-emerald-100" : "bg-red-50 border-red-100"}`}>
            <div className={`flex items-center gap-1.5 mb-1 ${session.hardViolations === 0 ? "text-emerald-600" : "text-red-500"}`}>
              {session.hardViolations === 0
                ? <CheckCircle2  size={14} />
                : <AlertTriangle size={14} />}
              <span className="text-[10px] font-bold uppercase tracking-wider">Hard</span>
            </div>
            <p className={`text-[22px] font-bold ${session.hardViolations === 0 ? "text-emerald-700" : "text-red-600"}`}>
              {session.hardViolations}
            </p>
            <p className="text-[10px] text-gray-400 font-medium mt-0.5">violations</p>
          </div>

          {/* Soft violations */}
          <div className="p-4 rounded-xl border bg-amber-50 border-amber-100">
            <div className="flex items-center gap-1.5 mb-1 text-amber-600">
              <AlertTriangle size={14} />
              <span className="text-[10px] font-bold uppercase tracking-wider">Soft</span>
            </div>
            <p className="text-[22px] font-bold text-amber-700">{session.softViolations}</p>
            <p className="text-[10px] text-gray-400 font-medium mt-0.5">violations</p>
          </div>

          {/* Validation warnings — from the pre-run validator, distinct from
              the GA's own hard/soft violation counts above. Null when no
              session_run audit entry exists for this session. */}
          <div className={`p-4 rounded-xl border ${!session.validationWarningCount ? "bg-emerald-50 border-emerald-100" : "bg-amber-50 border-amber-100"}`}>
            <div className={`flex items-center gap-1.5 mb-1 ${!session.validationWarningCount ? "text-emerald-600" : "text-amber-600"}`}>
              {!session.validationWarningCount
                ? <CheckCircle2  size={14} />
                : <AlertTriangle size={14} />}
              <span className="text-[10px] font-bold uppercase tracking-wider">Warnings</span>
            </div>
            <p className={`text-[22px] font-bold ${!session.validationWarningCount ? "text-emerald-700" : "text-amber-700"}`}>
              {session.validationWarningCount ?? "—"}
            </p>
            <p className="text-[10px] text-gray-400 font-medium mt-0.5">validation</p>
          </div>

          {/* Generations */}
          <div className="p-4 rounded-xl border bg-blue-50 border-blue-100">
            <div className="flex items-center gap-1.5 mb-1 text-blue-600">
              <Zap size={14} />
              <span className="text-[10px] font-bold uppercase tracking-wider">Generations</span>
            </div>
            <p className="text-[22px] font-bold text-blue-700">
              {session.generationCount ?? "—"}
            </p>
            <p className="text-[10px] text-gray-400 font-medium mt-0.5">iterations</p>
          </div>

          {/* Execution time */}
          <div className="p-4 rounded-xl border bg-gray-50 border-gray-100">
            <div className="flex items-center gap-1.5 mb-1 text-gray-500">
              <Clock size={14} />
              <span className="text-[10px] font-bold uppercase tracking-wider">Runtime</span>
            </div>
            <p className="text-[22px] font-bold text-gray-700">
              {formatMs(session.executionTimeMs)}
            </p>
            <p className="text-[10px] text-gray-400 font-medium mt-0.5">total time</p>
          </div>
        </div>
      ) : (
        /* Empty state for non-completed sessions */
        <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/50 p-6 text-center">
          {session.status === "running" && (
            <p className="text-[13px] text-gray-500 font-medium">
              Timetable generation is in progress. Please wait and refresh.
            </p>
          )}
          {session.status === "failed" && (
            <p className="text-[13px] text-red-500 font-medium">
              The last run failed. No timetable was generated.
              Reset the session to pending and run again.
            </p>
          )}
          {session.status === "pending" && (
            <p className="text-[13px] text-gray-500 font-medium">
              This session has not been run yet.
            </p>
          )}
        </div>
      )}

      {/* Timetable entry counts — only when entries exist */}
      {entryCount > 0 && (
        <div className="mt-4 pt-4 border-t border-gray-50 flex items-center gap-6 text-[12px]">
          <span className="text-gray-500 font-medium">
            <span className="font-bold text-gray-800">{entryCount}</span> entries
          </span>
          {overrideCount > 0 && (
            <span className="text-amber-600 font-medium">
              <span className="font-bold">{overrideCount}</span> override{overrideCount !== 1 ? "s" : ""}
            </span>
          )}
          {overrideCount === 0 && (
            <span className="text-emerald-600 font-medium">No overrides</span>
          )}
          {/* Diagnose Violations link — only when sessionId is provided and violations exist */}
          {sessionId !== undefined &&
            (session.hardViolations > 0 || session.softViolations > 0) && (
            <Link
              href={`/timetable-result/${sessionId}/violations`}
              className="ml-auto text-[11px] font-bold text-red-500 hover:text-red-600 transition-colors"
            >
              Diagnose Violations →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}