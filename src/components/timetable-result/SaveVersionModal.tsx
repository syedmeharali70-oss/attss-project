"use client";

/**
 * src/components/timetable-result/SaveVersionModal.tsx
 *
 * Modal for creating a named version snapshot of the current published
 * timetable. Calls POST /api/timetable-versions.
 *
 * Shown only when the session is published (Phase 27F).
 */

import React, { useState, useRef } from "react";
import { BookmarkPlus, X, AlertCircle } from "lucide-react";

export interface SaveVersionModalProps {
  termId:         number;
  entryCount:     number;
  getAuthHeaders: () => Record<string, string>;
  onClose:        () => void;
  onSuccess:      (versionNumber: number, label: string) => void;
}

export default function SaveVersionModal({
  termId,
  entryCount,
  getAuthHeaders,
  onClose,
  onSuccess,
}: SaveVersionModalProps) {
  const [label,       setLabel]       = useState("");
  const [description, setDescription] = useState("");
  const [saving,      setSaving]      = useState(false);
  const [error,       setError]       = useState<string | null>(null);
  const lockRef = useRef(false);

  async function handleSave() {
    const trimmedLabel = label.trim();
    if (!trimmedLabel) { setError("Version label is required."); return; }
    if (trimmedLabel.length > 100) { setError("Label must be at most 100 characters."); return; }
    if (lockRef.current) return;
    lockRef.current = true;
    setSaving(true);
    setError(null);

    try {
      const res = await fetch("/api/timetable-versions", {
        method:  "POST",
        headers: { ...getAuthHeaders(), "Content-Type": "application/json" },
        body:    JSON.stringify({
          termId,
          label:       trimmedLabel,
          description: description.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message ?? "Failed to save version.");
        return;
      }
      onSuccess(json.data.versionNumber, json.data.label);
      onClose();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSaving(false);
      lockRef.current = false;
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-gray-100 p-6 mx-4">
        {/* Header */}
        <div className="flex items-start justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#EEF5FF] flex items-center justify-center">
              <BookmarkPlus size={16} className="text-[#3B96FF]" />
            </div>
            <div>
              <h2 className="text-[14px] font-bold text-gray-950">Save Version</h2>
              <p className="text-[11px] text-gray-400 mt-0.5">{entryCount} entries will be snapshotted</p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-300 hover:text-gray-500 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Error */}
        {error && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-100 mb-4">
            <AlertCircle size={14} className="text-red-500 shrink-0 mt-0.5" />
            <span className="text-[12px] text-red-600">{error}</span>
          </div>
        )}

        {/* Form */}
        <div className="space-y-4">
          <div>
            <label className="block text-[11px] font-semibold text-gray-500 uppercase tracking-wide mb-1.5">
              Label <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Post-Eid adjustment"
              maxLength={100}
              className="w-full px-3.5 py-2.5 text-[13px] border border-gray-200 rounded-xl
                         focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30 focus:border-[#3B96FF]
                         placeholder:text-gray-300 transition-all"
            />
            <p className="text-[11px] text-gray-400 mt-1 text-right">{label.length}/100</p>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-gray-500 uppercase tracking-wide mb-1.5">
              Description <span className="text-gray-300">(optional)</span>
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief note about this checkpoint…"
              maxLength={500}
              rows={3}
              className="w-full px-3.5 py-2.5 text-[13px] border border-gray-200 rounded-xl
                         focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30 focus:border-[#3B96FF]
                         placeholder:text-gray-300 resize-none transition-all"
            />
            <p className="text-[11px] text-gray-400 mt-1 text-right">{description.length}/500</p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-2.5 mt-6">
          <button
            onClick={onClose}
            className="px-4 py-2 text-[12px] font-semibold text-gray-500
                       hover:text-gray-700 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !label.trim()}
            className="px-5 py-2 rounded-xl bg-[#3B96FF] text-white text-[12px] font-semibold
                       hover:bg-[#2d84f0] disabled:opacity-50 disabled:cursor-not-allowed
                       transition-all shadow-sm"
          >
            {saving ? "Saving…" : "Save Version"}
          </button>
        </div>
      </div>
    </div>
  );
}