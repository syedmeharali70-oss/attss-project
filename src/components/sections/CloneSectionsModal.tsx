"use client";

/**
 * src/components/sections/CloneSectionsModal.tsx
 *
 * Clones all of one academic term's sections into a different term by
 * calling POST /api/sections/clone-for-term. Never modifies the source
 * term's existing sections — only creates new ones for the target term.
 *
 * Follows the same structure, term-fetching pattern, and styling as
 * SectionFormModal.tsx. Uses apiFetch (HttpOnly cookie auth) — the
 * project's established standard since the Phase 2 auth migration.
 *
 * Validation and request-level errors (invalid selection, target term
 * already has sections, network error) are shown inline and keep the
 * modal open, matching SectionFormModal's existing pattern — the admin
 * can adjust the term selection and retry without losing context. On
 * success the modal closes and reports the cloned count back to the
 * caller, which is expected to show its own success toast and refresh
 * the section list (see sections/page.tsx).
 */

import React, { useState, useEffect, useRef } from "react";
import { X, Loader2, Copy, AlertCircle } from "lucide-react";
import { apiFetch } from "@/lib/apiFetch";

interface TermOption {
  termId:    number;
  label:     string;
  isCurrent: boolean;
}

interface CloneSectionsModalProps {
  isOpen:    boolean;
  onClose:   () => void;
  onSuccess: (sectionsCloned: number) => void;
}

export default function CloneSectionsModal({
  isOpen,
  onClose,
  onSuccess,
}: CloneSectionsModalProps) {
  const [sourceTermId, setSourceTermId] = useState<number | "">("");
  const [targetTermId, setTargetTermId] = useState<number | "">("");

  const [terms,        setTerms]        = useState<TermOption[]>([]);
  const [termsLoading, setTermsLoading] = useState(false);
  const [termsError,   setTermsError]   = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error,      setError]      = useState<string | null>(null);

  const submitLockRef = useRef(false);

  // Fetch academic terms for both dropdowns — same fetch pattern as
  // SectionFormModal's own term selector.
  useEffect(() => {
    if (!isOpen) return;

    setTermsLoading(true);
    setTermsError(null);

    apiFetch("/api/academic-terms")
      .then((r) => r.json())
      .then((res) => {
        if (res.success && Array.isArray(res.data)) {
          setTerms(res.data);
        } else {
          setTermsError(res.message || "Failed to load academic terms.");
        }
      })
      .catch(() => {
        setTermsError("Network error while loading academic terms.");
      })
      .finally(() => setTermsLoading(false));
  }, [isOpen]);

  // Reset form state each time the modal opens
  useEffect(() => {
    if (isOpen) {
      setSourceTermId("");
      setTargetTermId("");
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    if (!sourceTermId || !targetTermId) {
      setError("Please select both a source and a target academic term.");
      setSubmitting(false);
      submitLockRef.current = false;
      return;
    }

    if (sourceTermId === targetTermId) {
      setError("Source and target term must be different.");
      setSubmitting(false);
      submitLockRef.current = false;
      return;
    }

    try {
      const response = await apiFetch("/api/sections/clone-for-term", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceTermId: Number(sourceTermId),
          targetTermId: Number(targetTermId),
        }),
      });

      const resData = await response.json();
      if (!response.ok || !resData.success) {
        throw new Error(resData.message || "Failed to clone sections.");
      }

      onSuccess(resData.data.sectionsCloned);
      onClose();
    } catch (err: any) {
      setError(err.message || "An error occurred while cloning sections.");
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">

        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <h3 className="text-[14px] font-bold text-gray-950">
            Clone Sections to New Term
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          <p className="text-[12px] text-gray-400 font-medium -mt-1">
            Creates a new copy of every section from the source term for the target term.
            The source term's sections are never modified.
          </p>

          {error && (
            <div className="p-3 bg-red-50 border border-red-100 text-red-600 text-[12px] font-medium rounded-xl">
              {error}
            </div>
          )}

          {termsError && (
            <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-100 text-amber-700 text-[12px] font-medium rounded-xl">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{termsError}</span>
            </div>
          )}

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Source Academic Term *
            </label>
            <select
              required
              value={sourceTermId}
              disabled={termsLoading}
              onChange={(e) => setSourceTermId(e.target.value === "" ? "" : Number(e.target.value))}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all disabled:bg-gray-50 disabled:text-gray-400"
            >
              <option value="" disabled>
                {termsLoading ? "Loading terms..." : "Select the term to clone from"}
              </option>
              {terms.map((t) => (
                <option key={t.termId} value={t.termId}>
                  {t.label}{t.isCurrent ? " (Current)" : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Target Academic Term *
            </label>
            <select
              required
              value={targetTermId}
              disabled={termsLoading}
              onChange={(e) => setTargetTermId(e.target.value === "" ? "" : Number(e.target.value))}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all disabled:bg-gray-50 disabled:text-gray-400"
            >
              <option value="" disabled>
                {termsLoading ? "Loading terms..." : "Select the term to clone into"}
              </option>
              {terms.map((t) => (
                <option key={t.termId} value={t.termId}>
                  {t.label}{t.isCurrent ? " (Current)" : ""}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-gray-400 mt-1.5 font-medium">
              Must currently have zero sections — cloning never merges into an existing set.
            </p>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-50">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-gray-200 text-gray-600 rounded-xl text-[13px] font-bold hover:bg-gray-50 transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || termsLoading}
              className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] shadow-[0_4px_12px_rgba(59,150,255,0.15)] transition-all flex items-center gap-2 disabled:bg-blue-300 disabled:cursor-not-allowed"
            >
              {submitting ? <Loader2 size={15} className="animate-spin" /> : <Copy size={15} />}
              <span>{submitting ? "Cloning..." : "Clone Sections"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}