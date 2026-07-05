"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Loader2, Plus, AlertCircle } from "lucide-react";

interface AcademicTermOption {
  termId:    number;
  label:     string;
  isCurrent: boolean;
}

interface SchedulingSession {
  sessionId:  number;
  termId:     number;
  algorithm:  string;
  status:     "pending" | "running" | "completed" | "failed" | "published";
}

interface SchedulingSessionFormModalProps {
  isOpen:        boolean;
  onClose:       () => void;
  onSuccess:     () => void;
  sessionToEdit?: SchedulingSession | null;
}

export default function SchedulingSessionFormModal({
  isOpen,
  onClose,
  onSuccess,
  sessionToEdit,
}: SchedulingSessionFormModalProps) {
  const [formData, setFormData] = useState({
    termId:    0,
    algorithm: "GA",
  });

  const [terms,        setTerms]        = useState<AcademicTermOption[]>([]);
  const [termsLoading, setTermsLoading] = useState(false);
  const [termsError,   setTermsError]   = useState<string | null>(null);
  const [submitting,   setSubmitting]   = useState(false);
  const [error,        setError]        = useState<string | null>(null);

  const submitLockRef = useRef(false);

  const isEdit    = !!sessionToEdit;
  // Algorithm is only editable when the session is still pending
  const canEditAlgorithm = !isEdit || sessionToEdit?.status === 'pending';

  // Fetch academic terms for the selector
  useEffect(() => {
    if (!isOpen) return;

    setTermsLoading(true);
    setTermsError(null);

    const controller = new AbortController();
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    const token = match ? match[2] : "";
    const role  = localStorage.getItem("role") || "ADMIN";

    fetch("/api/academic-terms", {
      headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
      signal:  controller.signal,
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.success && Array.isArray(res.data)) {
          setTerms(res.data);
        } else {
          setTermsError(res.message || "Failed to load academic terms.");
        }
      })
      .catch((err) => {
        if (err.name === "AbortError") return;
        setTermsError("Network error while loading academic terms.");
      })
      .finally(() => setTermsLoading(false));

    return () => controller.abort();
  }, [isOpen]);

  // Sync form on edit/open
  useEffect(() => {
    if (sessionToEdit) {
      setFormData({
        termId:    sessionToEdit.termId,
        algorithm: sessionToEdit.algorithm,
      });
    } else {
      setFormData({ termId: 0, algorithm: "GA" });
    }
    setError(null);
  }, [sessionToEdit, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    if (!isEdit && !formData.termId) {
      setError("Please select an academic term.");
      setSubmitting(false);
      submitLockRef.current = false;
      return;
    }

    const url    = isEdit ? `/api/scheduling-sessions?id=${sessionToEdit!.sessionId}` : "/api/scheduling-sessions";
    const method = isEdit ? "PUT" : "POST";

    const payload: Record<string, unknown> = isEdit
      ? { algorithm: formData.algorithm }
      : { termId: formData.termId, algorithm: formData.algorithm };

    try {
      const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
      const token = match ? match[2] : "";
      const role  = localStorage.getItem("role") || "ADMIN";

      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
        body: JSON.stringify(payload),
      });

      const resData = await response.json();
      if (!response.ok || !resData.success) {
        throw new Error(resData.message || "Failed to save scheduling session.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "An error occurred while saving.");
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
            {isEdit ? "Edit Scheduling Session" : "Create Scheduling Session"}
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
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

          {/* Academic Term — shown on create, read-only display on edit */}
          {!isEdit ? (
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Academic Term *
              </label>
              <select
                required
                value={formData.termId}
                disabled={termsLoading}
                onChange={(e) => setFormData({ ...formData, termId: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all disabled:bg-gray-50 disabled:text-gray-400"
              >
                <option value={0} disabled>
                  {termsLoading ? "Loading terms..." : "Select an academic term"}
                </option>
                {terms.map((t) => (
                  <option key={t.termId} value={t.termId}>
                    {t.label}{t.isCurrent ? " (Current)" : ""}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Academic Term
              </label>
              <div className="w-full px-4 py-2.5 rounded-xl border border-gray-100 bg-gray-50 text-[13px] font-medium text-gray-500">
                {terms.find((t) => t.termId === sessionToEdit?.termId)?.label ?? `Term ID ${sessionToEdit?.termId}`}
                <span className="text-[11px] text-gray-400 ml-2">(cannot be changed)</span>
              </div>
            </div>
          )}

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Algorithm *
            </label>
            <input
              type="text"
              required
              disabled={!canEditAlgorithm}
              placeholder="e.g., GA"
              value={formData.algorithm}
              onChange={(e) => setFormData({ ...formData, algorithm: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800 disabled:bg-gray-50 disabled:text-gray-400"
            />
            {!canEditAlgorithm && (
              <p className="text-[11px] text-gray-400 mt-1.5">
                Algorithm cannot be changed once a session has started.
              </p>
            )}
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
              disabled={submitting || (termsLoading && !isEdit)}
              className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] shadow-[0_4px_12px_rgba(59,150,255,0.15)] transition-all flex items-center gap-2 disabled:bg-blue-300 disabled:cursor-not-allowed"
            >
              {submitting ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>{isEdit ? "Save Changes" : "Create Session"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}