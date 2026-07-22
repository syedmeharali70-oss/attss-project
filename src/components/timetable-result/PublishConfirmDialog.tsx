"use client";

/**
 * src/components/timetable-result/PublishConfirmDialog.tsx
 *
 * Confirmation dialog for the Publish action on the timetable result page.
 *
 * Displays session identity, violation summary, and an irreversibility warning
 * before the admin commits. An optional notes field (max 500 chars) is submitted
 * with the publish request.
 *
 * The dialog is controlled by the parent page — it receives open/close callbacks
 * and the session data to display. The publish API call happens here; on success
 * it calls onSuccess() so the parent can update its state without a full reload.
 */

import React, { useRef, useState } from "react";
import { X, AlertTriangle, BookMarked } from "lucide-react";
import { apiFetch } from "@/lib/apiFetch";

interface PublishDialogSession {
  sessionId:      number;
  hardViolations: number;
  softViolations: number;
  term: { label: string };
}

interface PublishConfirmDialogProps {
  session:    PublishDialogSession;
  onClose:    () => void;
  onSuccess:  (publishedAt: string) => void;
}

export default function PublishConfirmDialog({
  session,
  onClose,
  onSuccess,
}: PublishConfirmDialogProps) {
  const [notes,       setNotes]       = useState("");
  const [submitting,  setSubmitting]  = useState(false);
  const [error,       setError]       = useState<string | null>(null);
  const submitLockRef                 = useRef(false);

  const totalViolations = session.hardViolations + session.softViolations;
  const notesRemaining  = 500 - notes.length;

  const handlePublish = async () => {
    // Prevent duplicate submissions
    if (submitting || submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
      const res = await apiFetch(
        `/api/scheduling-sessions/${session.sessionId}/publish`,
        {
          method:  "POST",
          headers: { "Content-Type": "application/json" },
          body:    JSON.stringify({ notes: notes.trim() || null }),
        },
      );
      const data = await res.json();

      if (!res.ok || !data.success) {
        setError(data.message ?? "Failed to publish timetable.");
        return;
      }

      onSuccess(data.data.publishedAt);
    } catch {
      setError("Network error while publishing. Please try again.");
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">

        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <div className="flex items-center gap-2.5">
            <BookMarked size={16} className="text-purple-600" />
            <h3 className="text-[14px] font-bold text-gray-950">Publish Timetable</h3>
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
            <div className="p-3 bg-red-50 border border-red-100 text-red-600 text-[12px] font-medium rounded-xl">
              {error}
            </div>
          )}

          {/* Session summary */}
          <div className="bg-gray-50 rounded-xl p-4 space-y-2.5 text-[12px]">
            <div className="flex justify-between">
              <span className="text-gray-400 font-medium">Session</span>
              <span className="font-bold text-gray-800">#{session.sessionId}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400 font-medium">Academic Term</span>
              <span className="font-bold text-gray-800">{session.term.label}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400 font-medium">Hard Violations</span>
              <span className={`font-bold ${session.hardViolations === 0 ? "text-emerald-600" : "text-red-600"}`}>
                {session.hardViolations}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400 font-medium">Soft Violations</span>
              <span className="font-bold text-amber-600">{session.softViolations}</span>
            </div>
            <div className="border-t border-gray-100 pt-2.5 flex justify-between">
              <span className="text-gray-400 font-medium">Total Violations</span>
              <span className={`font-bold ${totalViolations === 0 ? "text-emerald-600" : "text-gray-800"}`}>
                {totalViolations}
              </span>
            </div>
          </div>

          {/* Hard violations warning */}
          {session.hardViolations > 0 && (
            <div className="flex items-start gap-2.5 p-3 bg-red-50 border border-red-100 text-red-700 text-[12px] font-medium rounded-xl">
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <span>
                This timetable has {session.hardViolations} hard violation{session.hardViolations !== 1 ? "s" : ""}.
                Hard violations indicate scheduling conflicts that may affect students.
                Consider reviewing violations before publishing.
              </span>
            </div>
          )}

          {/* Irreversibility warning */}
          <div className="flex items-start gap-2.5 p-3 bg-amber-50 border border-amber-100 text-amber-800 text-[12px] font-medium rounded-xl">
            <AlertTriangle size={15} className="shrink-0 mt-0.5" />
            <span>
              Publishing is irreversible. Once published, this timetable becomes
              the official schedule for <strong>{session.term.label}</strong> and
              cannot be unpublished. Constraint violations will be archived.
            </span>
          </div>

          {/* Notes field */}
          <div>
            <label htmlFor="publish-notes" className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wide">
              Notes <span className="text-gray-400 normal-case font-normal">(optional)</span>
            </label>
            <textarea
              id="publish-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={500}
              rows={3}
              disabled={submitting}
              placeholder="Add any notes about this publication…"
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[12px] text-gray-700 placeholder-gray-300 focus:outline-none focus:border-[#3B96FF] transition-all resize-none disabled:opacity-50"
            />
            <p className={`text-[10px] mt-1 text-right font-medium ${notesRemaining < 50 ? "text-amber-500" : "text-gray-400"}`}>
              {notesRemaining} characters remaining
            </p>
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
            onClick={handlePublish}
            disabled={submitting}
            className="flex items-center gap-2 px-5 py-2 rounded-xl bg-purple-600 text-white text-[12px] font-bold hover:bg-purple-700 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Publishing…
              </>
            ) : (
              <>
                <BookMarked size={14} />
                Publish Timetable
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}