"use client";

/**
 * src/app/(dashboard)/scheduling-sessions/CloneSessionModal.tsx
 *
 * Modal for cloning SectionCourseAssignment and/or SoftConstraintConfig rows
 * from a source session into the target session.
 *
 * The target session is provided by the parent (the session whose row the
 * admin clicked "Clone Into"). The admin picks the source session from a
 * dropdown that shows all sessions except the target itself.
 *
 * Source sessions in 'running' status are excluded from the dropdown — the
 * server also enforces this, but excluding them from the UI prevents a
 * confusing 409 response mid-flow.
 *
 * On success, calls onSuccess(result) so the parent page can show a
 * confirmation summary without a full reload.
 */

import React, { useRef, useState, useCallback } from "react";
import { Copy, X, AlertCircle } from "lucide-react";
import { apiFetch } from "@/lib/apiFetch";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SessionOption {
  sessionId: number;
  status:    string;
  term: { label: string };
}

export interface CloneResult {
  targetSessionId:          number;
  assignmentsCloned:        number;
  assignmentsUpdated:       number;
  assignmentsSkipped:       number;
  assignmentsSkippedManual: number;
  constraintConfigsCloned:  number;
}

interface CloneSessionModalProps {
  targetSession:   SessionOption;
  allSessions:     SessionOption[];   // all sessions — modal filters internally
  onClose:         () => void;
  onSuccess:       (result: CloneResult) => void;
}

// ── Status badge colours — kept minimal, matches project convention ────────────
const STATUS_BADGE: Record<string, string> = {
  pending:   "bg-gray-50   text-gray-500  border-gray-200",
  running:   "bg-blue-50   text-blue-600  border-blue-200",
  completed: "bg-emerald-50 text-emerald-600 border-emerald-100",
  failed:    "bg-red-50    text-red-500   border-red-100",
  published: "bg-purple-50 text-purple-600 border-purple-100",
};

// ── Component ─────────────────────────────────────────────────────────────────

export default function CloneSessionModal({
  targetSession,
  allSessions,
  onClose,
  onSuccess,
}: CloneSessionModalProps) {
  // Available sources: exclude the target and any running sessions.
  // Running sessions are excluded because the server blocks them with 409;
  // hiding them avoids a confusing error mid-flow.
  const availableSources = allSessions.filter(
    (s) => s.sessionId !== targetSession.sessionId && s.status !== "running",
  );

  const [sourceSessionId,       setSourceSessionId]       = useState<number | "">(
    availableSources.length === 1 ? availableSources[0].sessionId : "",
  );
  const [cloneAssignments,       setCloneAssignments]       = useState(true);
  const [cloneConstraintConfigs, setCloneConstraintConfigs] = useState(true);
  const [submitting,             setSubmitting]             = useState(false);
  const [error,                  setError]                  = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const bothUnchecked = !cloneAssignments && !cloneConstraintConfigs;

  const handleClone = useCallback(async () => {
    if (submitting || submitLockRef.current) return;
    if (!sourceSessionId)   { setError("Please select a source session.");  return; }
    if (bothUnchecked)      { setError("Select at least one item to clone."); return; }

    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
      const res = await apiFetch("/api/scheduling-sessions/clone", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceSessionId,
          targetSessionId: targetSession.sessionId,
          cloneAssignments,
          cloneConstraintConfigs,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setError(data.message ?? "Failed to clone session.");
        return;
      }

      onSuccess(data.data as CloneResult);
    } catch {
      setError("Network error while cloning. Please try again.");
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  }, [
    submitting,
    sourceSessionId,
    bothUnchecked,
    targetSession.sessionId,
    cloneAssignments,
    cloneConstraintConfigs,
    onSuccess,
  ]);

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">

        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <div className="flex items-center gap-2.5">
            <Copy size={16} className="text-[#3B96FF]" />
            <h3 className="text-[14px] font-bold text-gray-950">Clone Into Session</h3>
          </div>
          <button
            onClick={onClose}
            disabled={submitting}
            className="text-gray-400 hover:text-gray-600 transition-colors disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">

          {/* Error banner */}
          {error && (
            <div className="flex items-start gap-2.5 p-3 bg-red-50 border border-red-100 text-red-600 text-[12px] font-medium rounded-xl">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Target (read-only context) */}
          <div className="bg-gray-50 rounded-xl p-4 text-[12px] space-y-1.5">
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
              Cloning Into
            </p>
            <div className="flex items-center justify-between">
              <span className="font-bold text-gray-800">
                {targetSession.term.label} — Session #{targetSession.sessionId}
              </span>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${STATUS_BADGE[targetSession.status] ?? STATUS_BADGE.pending}`}>
                {targetSession.status}
              </span>
            </div>
          </div>

          {/* Source selector */}
          <div>
            <label
              htmlFor="clone-source"
              className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wide"
            >
              Copy From
            </label>
            {availableSources.length === 0 ? (
              <p className="text-[12px] text-gray-400 italic py-2">
                No other sessions available to clone from.
              </p>
            ) : (
              <select
                id="clone-source"
                value={sourceSessionId}
                onChange={(e) =>
                  setSourceSessionId(e.target.value === "" ? "" : parseInt(e.target.value, 10))
                }
                disabled={submitting}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[12px] text-gray-700 bg-white focus:outline-none focus:border-[#3B96FF] transition-all disabled:opacity-50"
              >
                <option value="">— Select a source session —</option>
                {availableSources.map((s) => (
                  <option key={s.sessionId} value={s.sessionId}>
                    {s.term.label} — Session #{s.sessionId} ({s.status})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Clone options */}
          <div>
            <p className="text-[12px] font-bold text-gray-600 mb-2.5 uppercase tracking-wide">
              What to Clone
            </p>
            <div className="space-y-2.5">
              <label className="flex items-start gap-3 cursor-pointer group">
                <input
                  type="checkbox"
                  checked={cloneAssignments}
                  onChange={(e) => setCloneAssignments(e.target.checked)}
                  disabled={submitting}
                  className="mt-0.5 w-4 h-4 accent-[#3B96FF] shrink-0"
                />
                <span className="text-[12px] text-gray-700">
                  <span className="font-bold">Section-Course Assignments</span>
                  <span className="block text-[11px] text-gray-400 mt-0.5">
                    Copies all course-to-section mappings, faculty hints, and room hints.
                    Inactive entities are filtered; stale faculty/room hints are cleared to null.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-3 cursor-pointer group">
                <input
                  type="checkbox"
                  checked={cloneConstraintConfigs}
                  onChange={(e) => setCloneConstraintConfigs(e.target.checked)}
                  disabled={submitting}
                  className="mt-0.5 w-4 h-4 accent-[#3B96FF] shrink-0"
                />
                <span className="text-[12px] text-gray-700">
                  <span className="font-bold">Constraint Weight Overrides</span>
                  <span className="block text-[11px] text-gray-400 mt-0.5">
                    Copies session-specific soft constraint weights.
                    Global defaults are not copied — they already apply automatically.
                  </span>
                </span>
              </label>
            </div>

            {bothUnchecked && (
              <p className="text-[11px] text-amber-600 font-medium mt-2">
                Select at least one item to clone.
              </p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-50 flex justify-end gap-3 bg-gray-50/50">
          <button
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 text-[12px] font-bold text-gray-500 hover:text-gray-700 transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleClone}
            disabled={submitting || !sourceSessionId || bothUnchecked || availableSources.length === 0}
            className="flex items-center gap-2 px-5 py-2 rounded-xl bg-[#3B96FF] text-white text-[12px] font-bold hover:bg-[#1A6FD4] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Cloning…
              </>
            ) : (
              <>
                <Copy size={14} />
                Clone
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}