"use client";

import React, { useState, useEffect, useCallback } from "react";
import SchedulingSessionFormModal from "@/components/scheduling-sessions/SchedulingSessionFormModal";
import CloneSessionModal, {
  type SessionOption,
  type CloneResult,
} from "@/app/(dashboard)/scheduling-sessions/CloneSessionModal";
import {
  BrainCircuit, Plus, Trash2, Edit, AlertCircle, RotateCcw, Copy, CheckCircle2,
  Play, Loader2,
} from "lucide-react";
import { apiFetch } from "@/lib/apiFetch";

// ── Types ─────────────────────────────────────────────────────────────────────

interface SchedulingSession {
  sessionId:       number;
  termId:          number;
  triggeredBy:     number;
  status:          "pending" | "running" | "completed" | "failed" | "published";
  algorithm:       string;
  fitnessScore:    number | null;
  hardViolations:  number;
  softViolations:  number;
  generationCount: number | null;
  createdAt:       string;
  startedAt:       string | null;
  finishedAt:      string | null;
  term?: { termId: number; label: string; isCurrent: boolean };
  triggeredByUser?: { email: string };
}

// ── Constants ─────────────────────────────────────────────────────────────────

const STATUS_COLORS: Record<string, string> = {
  pending:   "bg-gray-50 text-gray-500 border-gray-200",
  running:   "bg-blue-50 text-blue-600 border-blue-200",
  completed: "bg-emerald-50 text-emerald-600 border-emerald-100",
  failed:    "bg-red-50 text-red-500 border-red-100",
  published: "bg-purple-50 text-purple-600 border-purple-100",
};

const STATUS_LABELS: Record<string, string> = {
  pending:   "Pending",
  running:   "Running",
  completed: "Completed",
  failed:    "Failed",
  published: "Published",
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short", day: "numeric", year: "numeric",
  });
}

// ── Page component ─────────────────────────────────────────────────────────────

export default function SchedulingSessionsPage() {
  const [sessions,        setSessions]        = useState<SchedulingSession[]>([]);
  const [loading,         setLoading]         = useState(true);
  const [fetchError,      setFetchError]      = useState<string | null>(null);

  // Create/Edit modal state
  const [isModalOpen,     setIsModalOpen]     = useState(false);
  const [selectedSession, setSelectedSession] = useState<SchedulingSession | null>(null);

  // Clone modal state
  const [cloneTarget,     setCloneTarget]     = useState<SchedulingSession | null>(null);
  const [cloneSuccess,    setCloneSuccess]    = useState<CloneResult | null>(null);

  // Run state — tracks which session is currently being submitted to the GA
  const [runningSessionId, setRunningSessionId] = useState<number | null>(null);
  const [runError,         setRunError]         = useState<{ id: number; message: string } | null>(null);

  const fetchSessions = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res    = await apiFetch("/api/scheduling-sessions");
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setSessions(result.data);
      } else {
        setSessions([]);
        setFetchError(result.message || "Failed to load scheduling sessions.");
      }
    } catch (err) {
      console.error("Failed to fetch scheduling sessions", err);
      setSessions([]);
      setFetchError("Network error while loading scheduling sessions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchSessions(); }, [fetchSessions]);

  const handleReset = async (session: SchedulingSession) => {
    if (!confirm(
      `Reset "${session.algorithm}" session for "${session.term?.label}"? ` +
      "This will clear all generator metadata and return the session to pending. This cannot be undone."
    )) return;
    try {
      const res    = await apiFetch(`/api/scheduling-sessions?id=${session.sessionId}`, {
        method:  "PUT",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ status: "pending" }),
      });
      const result = await res.json();
      if (res.ok && result.success) { fetchSessions(); }
      else { alert(result.message || "Failed to reset session."); }
    } catch { alert("Network error while resetting the session."); }
  };

  const handleDelete = async (sessionId: number) => {
    if (!confirm(
      "Delete this scheduling session? Associated pre-generation assignments will also be removed. This cannot be undone."
    )) return;
    try {
      const res    = await apiFetch(`/api/scheduling-sessions?id=${sessionId}`, {
        method: "DELETE",
      });
      const result = await res.json();
      if (res.ok && result.success) { fetchSessions(); }
      else { alert(result.message || "Unable to delete this session."); }
    } catch { alert("Network error while deleting the session."); }
  };

  const handleCloneSuccess = useCallback((result: CloneResult) => {
    setCloneTarget(null);
    setCloneSuccess(result);
    // Refresh to show any status changes (none expected, but keeps data fresh)
    fetchSessions();
  }, [fetchSessions]);

  const handleRun = async (s: SchedulingSession) => {
    setRunningSessionId(s.sessionId);
    setRunError(null);
    try {
      const res    = await apiFetch(
        `/api/scheduling-sessions/${s.sessionId}/run`,
        { method: "POST" },
      );
      const result = await res.json();
      if (res.ok && result.success) {
        // Refresh list — session will now show "completed" status with results
        await fetchSessions();
      } else {
        setRunError({
          id:      s.sessionId,
          message: result.message ?? "Scheduler run failed.",
        });
        // Refresh anyway — status may have been set to "failed" by the server
        await fetchSessions();
      }
    } catch {
      setRunError({
        id:      s.sessionId,
        message: "Network error — the scheduler may still be running. Refresh to check status.",
      });
    } finally {
      setRunningSessionId(null);
    }
  };

  // Convert sessions to the shape CloneSessionModal expects
  const sessionOptions: SessionOption[] = sessions.map((s) => ({
    sessionId: s.sessionId,
    status:    s.status,
    term:      { label: s.term?.label ?? `Term #${s.termId}` },
  }));

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <BrainCircuit size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Scheduling Sessions</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Manage timetable generation runs per academic term
            </p>
          </div>
        </div>
        <button
          onClick={() => { setSelectedSession(null); setIsModalOpen(true); }}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
        >
          <Plus size={16} />
          <span>New Session</span>
        </button>
      </div>

      {/* Error banner */}
      {fetchError && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl text-[12px] font-medium bg-red-50 text-red-600 border border-red-100">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>{fetchError}</span>
        </div>
      )}

      {/* Clone success banner */}
      {cloneSuccess && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl text-[12px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-100">
          <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
          <span>
            Clone complete — {cloneSuccess.assignmentsCloned} assignment{cloneSuccess.assignmentsCloned !== 1 ? "s" : ""} copied
            {cloneSuccess.assignmentsSkipped > 0 && `, ${cloneSuccess.assignmentsSkipped} skipped (inactive entities)`}
            {cloneSuccess.constraintConfigsCloned > 0 && `, ${cloneSuccess.constraintConfigsCloned} constraint override${cloneSuccess.constraintConfigsCloned !== 1 ? "s" : ""} copied`}.
          </span>
        </div>
      )}

      {/* Session table */}
      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-gray-950">Session Registry</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Total: {sessions.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading scheduling sessions...
          </div>
        ) : sessions.length === 0 && !fetchError ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No scheduling sessions yet. Create one to begin timetable generation.
          </div>
        ) : sessions.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Session</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Term</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Status</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Algorithm</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Results</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Created</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {sessions.map((s) => (
                  <React.Fragment key={s.sessionId}>
                  <tr className="hover:bg-gray-50/60 transition-colors group">

                    {/* Session ID + creator */}
                    <td className="py-3.5 px-4">
                      <span className="text-[#3B96FF] font-bold text-[14px] block">
                        Session #{s.sessionId}
                      </span>
                      <span className="text-[11px] text-gray-400 block font-normal">
                        by {s.triggeredByUser?.email ?? "unknown"}
                      </span>
                    </td>

                    {/* Term */}
                    <td className="py-3.5 px-4">
                      <span className="text-[12px] font-bold text-gray-700 block">
                        {s.term?.label ?? `Term #${s.termId}`}
                      </span>
                      {s.term?.isCurrent && (
                        <span className="text-[10px] text-emerald-600 font-bold">Current</span>
                      )}
                    </td>

                    {/* Status */}
                    <td className="py-3.5 px-4 text-center">
                      <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border inline-block ${STATUS_COLORS[s.status] ?? ""}`}>
                        {STATUS_LABELS[s.status] ?? s.status}
                      </span>
                    </td>

                    {/* Algorithm */}
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {s.algorithm}
                      </span>
                    </td>

                    {/* Results */}
                    <td className="py-3.5 px-4 text-center">
                      {s.fitnessScore !== null ? (
                        <div className="space-y-0.5">
                          <span className="text-[11px] text-gray-600 font-medium block">
                            Fitness: {s.fitnessScore.toFixed(2)}
                          </span>
                          <span className="text-[11px] text-red-500 font-medium block">
                            Hard: {s.hardViolations} · Soft: {s.softViolations}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[11px] text-gray-300 font-medium">—</span>
                      )}
                    </td>

                    {/* Created */}
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[11px] text-gray-500 font-medium">
                        {formatDateTime(s.createdAt)}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="py-3.5 px-4 text-right space-x-1">
                      {/* Run: only pending sessions can be run */}
                      {s.status === "pending" && (
                        <button
                          onClick={() => handleRun(s)}
                          disabled={runningSessionId === s.sessionId}
                          className="p-1.5 rounded-lg text-gray-400 hover:bg-emerald-50 hover:text-emerald-600 opacity-0 group-hover:opacity-100 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                          title="Run scheduler"
                        >
                          {runningSessionId === s.sessionId
                            ? <Loader2 size={15} className="animate-spin" />
                            : <Play size={15} />}
                        </button>
                      )}

                      {/* Edit: only pending sessions can change algorithm */}
                      {s.status === "pending" && (
                        <button
                          onClick={() => { setSelectedSession(s); setIsModalOpen(true); }}
                          className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                          title="Edit session"
                        >
                          <Edit size={15} />
                        </button>
                      )}

                      {/* Clone Into: only pending sessions can receive cloned data */}
                      {s.status === "pending" && (
                        <button
                          onClick={() => { setCloneSuccess(null); setCloneTarget(s); }}
                          className="p-1.5 rounded-lg text-gray-400 hover:bg-blue-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                          title="Clone assignments from another session into this one"
                        >
                          <Copy size={15} />
                        </button>
                      )}

                      {/* Reset: only failed sessions */}
                      {s.status === "failed" && (
                        <button
                          onClick={() => handleReset(s)}
                          className="p-1.5 rounded-lg text-gray-400 hover:bg-amber-50 hover:text-amber-500 opacity-0 group-hover:opacity-100 transition-all"
                          title="Reset to pending"
                        >
                          <RotateCcw size={15} />
                        </button>
                      )}

                      {/* Delete: not available for running or published sessions */}
                      {s.status !== "running" && s.status !== "published" && (
                        <button
                          onClick={() => handleDelete(s.sessionId)}
                          className="p-1.5 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all"
                          title="Delete session"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                  {/* Inline run error — shown below the row when the GA run fails */}
                  {runError?.id === s.sessionId && (
                    <tr>
                      <td colSpan={7} className="px-4 pt-0 pb-3">
                        <div className="flex items-start gap-2 p-2.5 rounded-lg bg-red-50 border border-red-100">
                          <AlertCircle size={13} className="text-red-500 shrink-0 mt-0.5" />
                          <span className="text-[11px] text-red-600 font-medium">{runError.message}</span>
                        </div>
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      {/* Create/Edit modal */}
      <SchedulingSessionFormModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setSelectedSession(null); }}
        onSuccess={fetchSessions}
        sessionToEdit={selectedSession}
      />

      {/* Clone modal — only mounted when a target session is selected */}
      {cloneTarget && (
        <CloneSessionModal
          targetSession={{
            sessionId: cloneTarget.sessionId,
            status:    cloneTarget.status,
            term:      { label: cloneTarget.term?.label ?? `Term #${cloneTarget.termId}` },
          }}
          allSessions={sessionOptions}
          onClose={() => setCloneTarget(null)}
          onSuccess={handleCloneSuccess}
        />
      )}
    </div>
  );
}