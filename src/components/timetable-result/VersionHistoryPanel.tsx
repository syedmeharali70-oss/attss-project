"use client";

/**
 * src/components/timetable-result/VersionHistoryPanel.tsx
 *
 * Slide-over panel showing the version history for a published timetable term.
 * Calls GET /api/timetable-versions?termId=X.
 *
 * Features:
 *   • Lists all versions newest-first with V{n} badge, label, date, entry count
 *   • Active version badge (derived from PublishedTimetable.activeVersionId)
 *   • Compare action: opens DiffPanel with this version vs active version
 *   • Restore action: opens RestoreDialog
 */

import React, { useEffect, useState, useCallback } from "react";
import { X, History, CheckCircle2, AlertCircle, Loader2, RotateCcw, GitCompare, BookmarkPlus } from "lucide-react";
import RestoreDialog, { type VersionRef } from "./RestoreDialog";
import DiffPanel from "./DiffPanel";

interface VersionRow {
  versionId:     number;
  versionNumber: number;
  label:         string;
  description:   string | null;
  createdAt:     string;
  entryCount:    number;
  createdByName: string;
  isActive:      boolean;
}

export interface VersionHistoryPanelProps {
  termId:              number;
  currentVersionId?:   number | null;  // active version to use as default compare target
  getAuthHeaders:      () => Record<string, string>;
  onClose:             () => void;
  onRestoreSuccess:    () => void;      // parent refreshes entries + badge
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short", day: "numeric", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

export default function VersionHistoryPanel({
  termId,
  currentVersionId,
  getAuthHeaders,
  onClose,
  onRestoreSuccess,
}: VersionHistoryPanelProps) {
  const [versions,       setVersions]       = useState<VersionRow[]>([]);
  const [activeId,       setActiveId]       = useState<number | null>(null);
  const [loading,        setLoading]        = useState(true);
  const [error,          setError]          = useState<string | null>(null);
  const [restoreTarget,  setRestoreTarget]  = useState<VersionRef | null>(null);
  const [diffVersionIds, setDiffVersionIds] = useState<[number, number] | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/timetable-versions?termId=${termId}`, { headers: getAuthHeaders() })
      .then((r) => r.json())
      .then((json) => {
        if (!json.success) { setError(json.message ?? "Failed to load versions."); return; }
        setVersions(json.data.versions);
        setActiveId(json.data.activeVersionId);
      })
      .catch(() => setError("Network error. Please try again."))
      .finally(() => setLoading(false));
  }, [termId, getAuthHeaders]);

  useEffect(() => { load(); }, [load]);

  function handleRestoreSuccess() {
    onRestoreSuccess();
    load(); // refresh the list so the active badge moves
  }

  // The version to compare against when the admin clicks "Compare":
  // use the currently active version, falling back to the most recent version.
  function compareTarget(excludeId: number): number | null {
    if (activeId && activeId !== excludeId) return activeId;
    const other = versions.find((v) => v.versionId !== excludeId);
    return other?.versionId ?? null;
  }

  return (
    <>
      <div className="fixed inset-0 z-40 flex justify-end">
        {/* Backdrop */}
        <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />

        {/* Panel */}
        <div className="relative w-full max-w-md h-full bg-white shadow-2xl flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between p-5 border-b border-gray-100">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#EEF5FF] flex items-center justify-center">
                <History size={16} className="text-[#3B96FF]" />
              </div>
              <div>
                <h2 className="text-[14px] font-bold text-gray-950">Version History</h2>
                <p className="text-[11px] text-gray-400 mt-0.5">{versions.length} snapshot{versions.length !== 1 ? "s" : ""}</p>
              </div>
            </div>
            <button onClick={onClose} className="text-gray-300 hover:text-gray-500 transition-colors">
              <X size={18} />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5">
            {loading && (
              <div className="flex items-center justify-center h-32 text-gray-400">
                <Loader2 size={18} className="animate-spin mr-2" />
                <span className="text-[12px]">Loading history…</span>
              </div>
            )}
            {error && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-100">
                <AlertCircle size={14} className="text-red-500 shrink-0 mt-0.5" />
                <span className="text-[12px] text-red-600">{error}</span>
              </div>
            )}
            {!loading && !error && versions.length === 0 && (
              <div className="text-center py-12">
                <BookmarkPlus size={28} className="text-gray-200 mx-auto mb-3" />
                <p className="text-[13px] font-semibold text-gray-400">No versions saved yet</p>
                <p className="text-[11px] text-gray-300 mt-1">
                  Use "Save Version" to create your first snapshot.
                </p>
              </div>
            )}
            {!loading && !error && versions.length > 0 && (
              <div className="space-y-3">
                {versions.map((v) => (
                  <div
                    key={v.versionId}
                    className={`rounded-xl border p-4 transition-all ${
                      v.isActive
                        ? "border-[#3B96FF]/30 bg-[#F0F7FF]"
                        : "border-gray-100 bg-white hover:border-gray-200"
                    }`}
                  >
                    {/* Version header row */}
                    <div className="flex items-start justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                          v.isActive
                            ? "bg-[#3B96FF] text-white"
                            : "bg-gray-100 text-gray-600"
                        }`}>
                          V{v.versionNumber}
                        </span>
                        {v.isActive && (
                          <span className="flex items-center gap-1 text-[10px] font-semibold text-[#3B96FF]">
                            <CheckCircle2 size={10} />
                            Active
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-gray-400">{v.entryCount} entries</span>
                    </div>

                    {/* Label */}
                    <p className="text-[12px] font-semibold text-gray-800 mb-0.5 leading-tight">
                      {v.label}
                    </p>
                    {v.description && (
                      <p className="text-[11px] text-gray-400 mb-2 leading-relaxed">{v.description}</p>
                    )}
                    <p className="text-[10px] text-gray-400">
                      {v.createdByName} · {formatDate(v.createdAt)}
                    </p>

                    {/* Actions */}
                    <div className="flex gap-2 mt-3">
                      {/* Compare — only show if another version exists to compare with */}
                      {compareTarget(v.versionId) !== null && (
                        <button
                          onClick={() => {
                            const target = compareTarget(v.versionId)!;
                            setDiffVersionIds([v.versionId, target]);
                          }}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200
                                     text-[11px] font-medium text-gray-500 hover:text-[#3B96FF]
                                     hover:border-[#3B96FF]/30 transition-all"
                        >
                          <GitCompare size={11} />
                          Compare
                        </button>
                      )}

                      {/* Restore — not available for the currently active version */}
                      {!v.isActive && (
                        <button
                          onClick={() =>
                            setRestoreTarget({
                              versionId:     v.versionId,
                              versionNumber: v.versionNumber,
                              label:         v.label,
                              entryCount:    v.entryCount,
                            })
                          }
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200
                                     text-[11px] font-medium text-gray-500 hover:text-amber-600
                                     hover:border-amber-200 transition-all"
                        >
                          <RotateCcw size={11} />
                          Restore
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Restore dialog — rendered on top of the history panel */}
      {restoreTarget && (
        <RestoreDialog
          version={restoreTarget}
          getAuthHeaders={getAuthHeaders}
          onClose={() => setRestoreTarget(null)}
          onSuccess={handleRestoreSuccess}
        />
      )}

      {/* Diff panel — rendered on top of everything */}
      {diffVersionIds && (
        <DiffPanel
          versionIdA={diffVersionIds[0]}
          versionIdB={diffVersionIds[1]}
          getAuthHeaders={getAuthHeaders}
          onClose={() => setDiffVersionIds(null)}
        />
      )}
    </>
  );
}