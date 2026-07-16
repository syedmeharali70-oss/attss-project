"use client";

/**
 * src/components/timetable-result/RestoreDialog.tsx
 *
 * Confirmation modal before executing a timetable version rollback.
 * Calls POST /api/timetable-versions/[versionId]/rollback.
 *
 * On success: calls onSuccess() so the parent page can refresh entries
 * and the active version badge.
 *
 * On 409 with conflicts: surfaces the structured conflict payload so the
 * admin knows which entries must be resolved manually via PATCH before retrying.
 */

import React, { useState, useRef } from "react";
import { RotateCcw, X, AlertCircle, AlertTriangle } from "lucide-react";

export interface VersionRef {
  versionId:     number;
  versionNumber: number;
  label:         string;
  entryCount:    number;
}

interface ConflictEntry {
  entryId: number;
  current: { facultyId: number; roomId: number; slotId: number };
  target:  { facultyId: number; roomId: number; slotId: number };
}

export interface RestoreDialogProps {
  version:        VersionRef;
  getAuthHeaders: () => Record<string, string>;
  onClose:        () => void;
  onSuccess:      () => void;
}

export default function RestoreDialog({
  version,
  getAuthHeaders,
  onClose,
  onSuccess,
}: RestoreDialogProps) {
  const [reason,    setReason]    = useState("");
  const [restoring, setRestoring] = useState(false);
  const [error,     setError]     = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<ConflictEntry[] | null>(null);
  const lockRef = useRef(false);

  async function handleRestore() {
    if (lockRef.current) return;
    lockRef.current = true;
    setRestoring(true);
    setError(null);
    setConflicts(null);

    try {
      const res = await fetch(
        `/api/timetable-versions/${version.versionId}/rollback`,
        {
          method:  "POST",
          headers: { ...getAuthHeaders(), "Content-Type": "application/json" },
          body:    JSON.stringify({ reason: reason.trim() || null }),
        },
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message ?? "Rollback failed.");
        if (json.conflicts) setConflicts(json.conflicts);
        return;
      }
      onSuccess();
      onClose();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setRestoring(false);
      lockRef.current = false;
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-gray-100 p-6 mx-4 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-50 flex items-center justify-center">
              <RotateCcw size={16} className="text-amber-500" />
            </div>
            <div>
              <h2 className="text-[14px] font-bold text-gray-950">Restore Version</h2>
              <p className="text-[11px] text-gray-400 mt-0.5">
                V{version.versionNumber} · {version.label}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-300 hover:text-gray-500 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Warning */}
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-100 mb-5">
          <AlertTriangle size={15} className="text-amber-500 shrink-0 mt-0.5" />
          <p className="text-[12px] text-amber-700 leading-relaxed">
            This will overwrite the current timetable with{" "}
            <span className="font-semibold">{version.entryCount} entries</span> from V{version.versionNumber}.
            A new version will be created automatically as a record of this restore.
            This action cannot be undone without another restore.
          </p>
        </div>

        {/* Error / conflict payload */}
        {error && (
          <div className="mb-4">
            <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-100">
              <AlertCircle size={14} className="text-red-500 shrink-0 mt-0.5" />
              <span className="text-[12px] text-red-600">{error}</span>
            </div>
            {conflicts && conflicts.length > 0 && (
              <div className="mt-3">
                <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide mb-2">
                  Conflicting entries ({conflicts.length}) — resolve via individual edits:
                </p>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {conflicts.map((c) => (
                    <div
                      key={c.entryId}
                      className="flex items-center justify-between p-2.5 rounded-lg bg-red-50 border border-red-100"
                    >
                      <span className="text-[11px] font-semibold text-red-700">
                        Entry #{c.entryId}
                      </span>
                      <div className="text-[10px] text-gray-500 text-right">
                        <span className="text-red-500">Current:</span>{" "}
                        F{c.current.facultyId} R{c.current.roomId} S{c.current.slotId}
                        {" → "}
                        <span className="text-emerald-600">Target:</span>{" "}
                        F{c.target.facultyId} R{c.target.roomId} S{c.target.slotId}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Reason field */}
        <div className="mb-5">
          <label className="block text-[11px] font-semibold text-gray-500 uppercase tracking-wide mb-1.5">
            Reason <span className="text-gray-300">(optional)</span>
          </label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why is this version being restored?"
            maxLength={500}
            rows={2}
            className="w-full px-3.5 py-2.5 text-[13px] border border-gray-200 rounded-xl
                       focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30 focus:border-[#3B96FF]
                       placeholder:text-gray-300 resize-none transition-all"
          />
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-2.5">
          <button
            onClick={onClose}
            className="px-4 py-2 text-[12px] font-semibold text-gray-500 hover:text-gray-700 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleRestore}
            disabled={restoring}
            className="px-5 py-2 rounded-xl bg-amber-500 text-white text-[12px] font-semibold
                       hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed
                       transition-all shadow-sm"
          >
            {restoring ? "Restoring…" : "Confirm Restore"}
          </button>
        </div>
      </div>
    </div>
  );
}