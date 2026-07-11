"use client";

/**
 * src/app/(dashboard)/timetable-result/page.tsx
 *
 * NAVIGATION HELPER ONLY.
 *
 * This page lists scheduling sessions that have a viewable timetable
 * (status: completed or published) so the admin can select one to inspect.
 *
 * Scope boundary — this page does NOT:
 *   - Allow editing or deleting sessions
 *   - Trigger scheduler runs
 *   - Show violation details
 *   - Manage publications
 *
 * All of those concerns belong to other pages. This page's sole job is to
 * provide a navigable list of sessions that have timetable data available,
 * linking each to /timetable-result/[sessionId].
 */

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { TableProperties, AlertCircle, ChevronRight, CheckCircle2, BookMarked } from "lucide-react";

interface SessionListItem {
  sessionId:      number;
  status:         string;
  algorithm:      string;
  fitnessScore:   number | null;
  hardViolations: number;
  softViolations: number;
  generationCount: number | null;
  startedAt:      string | null;
  finishedAt:     string | null;
  term: {
    termId: number;
    label:  string;
  };
}

const STATUS_COLORS: Record<string, string> = {
  completed: "bg-emerald-50 text-emerald-600 border-emerald-100",
  published: "bg-purple-50 text-purple-600 border-purple-100",
};

const STATUS_ICONS: Record<string, React.ReactNode> = {
  completed: <CheckCircle2 size={12} className="shrink-0" />,
  published: <BookMarked   size={12} className="shrink-0" />,
};

function formatExecutionTime(startedAt: string | null, finishedAt: string | null): string {
  if (!startedAt || !finishedAt) return "—";
  const ms = new Date(finishedAt).getTime() - new Date(startedAt).getTime();
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export default function TimetableResultListPage() {
  const router = useRouter();
  const [sessions,    setSessions]    = useState<SessionListItem[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [fetchError,  setFetchError]  = useState<string | null>(null);

  const getAuthHeaders = (): Record<string, string> => {
    if (typeof window === "undefined") return {};
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    const token = match ? match[2] : "";
    const role  = localStorage.getItem("role") || "ADMIN";
    return {
      "Content-Type": "application/json",
      Authorization:  `Bearer ${token}`,
      "x-user-role":  role,
    };
  };

  const fetchSessions = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res    = await fetch("/api/scheduling-sessions", {
        headers: getAuthHeaders(),
      });
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        // Filter client-side to completed/published in case the API doesn't support multi-value status
        const viewable = result.data.filter(
          (s: SessionListItem) => s.status === "completed" || s.status === "published"
        );
        setSessions(viewable);
      } else {
        setSessions([]);
        setFetchError(result.message || "Failed to load sessions.");
      }
    } catch {
      setSessions([]);
      setFetchError("Network error while loading sessions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchSessions(); }, [fetchSessions]);

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <TableProperties size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Timetable Results</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Select a completed or published session to view its generated timetable
            </p>
          </div>
        </div>
      </div>

      {/* Error banner */}
      {fetchError && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl text-[12px] font-medium bg-red-50 text-red-600 border border-red-100">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>{fetchError}</span>
        </div>
      )}

      {/* Session list */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-50 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-gray-950">Available Results</h3>
          {!loading && (
            <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
              {sessions.length} {sessions.length === 1 ? "session" : "sessions"}
            </span>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading sessions…
          </div>
        ) : sessions.length === 0 && !fetchError ? (
          <div className="text-center py-16 px-6 text-gray-400 font-medium border-t border-gray-50">
            <TableProperties size={32} className="mx-auto mb-3 text-gray-200" />
            <p className="text-[13px] font-bold text-gray-500 mb-1">No results available yet</p>
            <p className="text-[12px]">
              Run the scheduler on a pending session first. Completed and published sessions appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-50">
            {sessions.map((session) => (
              <button
                key={session.sessionId}
                onClick={() => router.push(`/timetable-result/${session.sessionId}`)}
                className="w-full text-left px-6 py-4 hover:bg-gray-50/60 transition-colors group flex items-center gap-4"
              >
                {/* Status badge */}
                <span className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-full border shrink-0 ${STATUS_COLORS[session.status] ?? "bg-gray-50 text-gray-500 border-gray-200"}`}>
                  {STATUS_ICONS[session.status]}
                  {session.status}
                </span>

                {/* Term + session info */}
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-bold text-gray-900 truncate">
                    {session.term.label}
                  </p>
                  <p className="text-[11px] text-gray-400 font-medium mt-0.5">
                    Session #{session.sessionId} · {session.algorithm}
                  </p>
                </div>

                {/* Stats */}
                <div className="flex items-center gap-6 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-[11px] font-bold text-gray-700">
                      {session.hardViolations === 0
                        ? <span className="text-emerald-600">No hard violations</span>
                        : <span className="text-red-500">{session.hardViolations} hard</span>
                      }
                    </p>
                    <p className="text-[10px] text-gray-400 mt-0.5">
                      {session.softViolations} soft · {session.generationCount ?? "—"} gen
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-[11px] font-bold text-gray-700">
                      {formatExecutionTime(session.startedAt, session.finishedAt)}
                    </p>
                    <p className="text-[10px] text-gray-400 mt-0.5">runtime</p>
                  </div>
                  <ChevronRight size={16} className="text-gray-300 group-hover:text-[#3B96FF] transition-colors" />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}