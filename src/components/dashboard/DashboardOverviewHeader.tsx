"use client";

/**
 * src/components/dashboard/DashboardOverviewHeader.tsx
 *
 * Top section of the Dashboard Overview page, containing:
 *   - Welcome greeting with the admin's name
 *   - Live scheduler running badge (visible only when a run is active)
 *   - Active Academic Term card
 *   - Latest Published Timetable card with link to the timetable result page
 *
 * All data is received as props — this component never fetches.
 * Loading skeletons are shown inline for the two context cards while
 * the parent page awaits the fetchDashboardData result.
 */

import React from "react";
import Link  from "next/link";
import { CheckCircle2, Radio, ArrowRight } from "lucide-react";

import { formatShortDate }                   from "@/lib/dashboard/dashboardHelpers";
import type { DashboardSession }             from "@/lib/dashboard/types";
import type { DashboardPublishedTimetable }  from "@/lib/dashboard/types";

// ── Props ─────────────────────────────────────────────────────────────────────

interface Props {
  userName:        string;
  loading:         boolean;
  runningSessions: DashboardSession[];
  activeTerm:      { termId: number; label: string; isCurrent: boolean } | null;
  latestPublished: DashboardPublishedTimetable | null;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function DashboardOverviewHeader({
  userName,
  loading,
  runningSessions,
  activeTerm,
  latestPublished,
}: Props) {
  return (
    <>
      {/* Welcome greeting + live scheduler pulse badge */}
      <div className="flex flex-col sm:flex-row sm:items-center
                      sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] md:text-[22px] font-bold text-gray-950">
            Welcome back, {userName}
          </h1>
          <p className="text-[12px] text-gray-400 mt-1">
            Here&apos;s a live overview of your timetable system.
          </p>
        </div>

        {/* Pulse badge — only visible while a scheduler run is active */}
        {runningSessions.length > 0 && (
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl
                          bg-blue-50 border border-blue-100 shrink-0">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full
                               rounded-full bg-blue-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5
                               bg-blue-500" />
            </span>
            <span className="text-[12px] font-semibold text-blue-700">
              Scheduler running
              {runningSessions[0].term && ` — ${runningSessions[0].term.label}`}
            </span>
          </div>
        )}
      </div>

      {/* Context strip: active term + latest published timetable */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

        {/* Active academic term */}
        <div className="bg-white rounded-xl border border-gray-100
                        shadow-[0_2px_8px_rgba(0,0,0,0.02)] p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#EEF5FF] flex items-center
                            justify-center shrink-0">
              <Radio size={16} className="text-[#3B96FF]" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold text-gray-400 uppercase
                            tracking-wide mb-0.5">
                Active Academic Term
              </p>
              {loading ? (
                <div className="h-5 w-32 bg-gray-100 rounded animate-pulse mt-1" />
              ) : activeTerm ? (
                <p className="text-[15px] font-bold text-gray-950 truncate">
                  {activeTerm.label}
                </p>
              ) : (
                <p className="text-[13px] text-gray-400 italic">
                  No active term set
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Latest published timetable */}
        <div className="bg-white rounded-xl border border-gray-100
                        shadow-[0_2px_8px_rgba(0,0,0,0.02)] p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 flex items-center
                            justify-center shrink-0">
              <CheckCircle2 size={16} className="text-emerald-600" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold text-gray-400 uppercase
                            tracking-wide mb-0.5">
                Latest Published Timetable
              </p>
              {loading ? (
                <div className="h-5 w-40 bg-gray-100 rounded animate-pulse mt-1" />
              ) : latestPublished ? (
                <>
                  <p className="text-[15px] font-bold text-gray-950 truncate">
                    {latestPublished.termLabel}
                  </p>
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    {formatShortDate(latestPublished.publishedAt)}
                    {" · "}
                    {latestPublished.publishedByName}
                    {latestPublished.hardViolations === 0 && (
                      <span className="ml-1.5 text-emerald-600 font-semibold">
                        · Perfect schedule
                      </span>
                    )}
                  </p>
                </>
              ) : (
                <p className="text-[13px] text-gray-400 italic">
                  No timetable published yet
                </p>
              )}
            </div>
            {latestPublished && (
              <Link
                href="/timetable-result"
                aria-label="View latest timetable"
                className="shrink-0 text-[#3B96FF] hover:text-[#2d7de0]
                           transition-colors"
              >
                <ArrowRight size={16} />
              </Link>
            )}
          </div>
        </div>

      </div>
    </>
  );
}