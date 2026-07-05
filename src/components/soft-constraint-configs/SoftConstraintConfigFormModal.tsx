"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Loader2, Plus, AlertCircle } from "lucide-react";

interface SessionOption {
  sessionId: number;
  algorithm: string;
  status:    string;
  term?: { label: string };
}

interface SoftConstraintConfig {
  configId:       number;
  sessionId:      number | null;
  constraintName: string;
  weight:         number;
  description:    string | null;
  isActive:       boolean;
}

interface SoftConstraintConfigFormModalProps {
  isOpen:         boolean;
  onClose:        () => void;
  onSuccess:      () => void;
  configToEdit?:  SoftConstraintConfig | null;
}

export default function SoftConstraintConfigFormModal({
  isOpen,
  onClose,
  onSuccess,
  configToEdit,
}: SoftConstraintConfigFormModalProps) {
  const [formData, setFormData] = useState({
    sessionId:      "" as string,     // "" = global (null), or stringified int
    constraintName: "",
    weight:         1.0,
    description:    "",
    isActive:       true,
  });

  const [sessions,        setSessions]        = useState<SessionOption[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError,   setSessionsError]   = useState<string | null>(null);
  const [submitting,      setSubmitting]      = useState(false);
  const [error,           setError]           = useState<string | null>(null);

  const submitLockRef = useRef(false);

  const isEdit = !!configToEdit;
  // sessionId is identity field — cannot change after creation
  const canChangeSession = !isEdit;

  // Fetch scheduling sessions for the selector
  useEffect(() => {
    if (!isOpen) return;

    setSessionsLoading(true);
    setSessionsError(null);

    const controller = new AbortController();
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    const token = match ? match[2] : "";
    const role  = localStorage.getItem("role") || "ADMIN";

    fetch("/api/scheduling-sessions", {
      headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
      signal:  controller.signal,
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.success && Array.isArray(res.data)) {
          setSessions(res.data);
        } else {
          setSessionsError(res.message || "Failed to load scheduling sessions.");
        }
      })
      .catch((err) => {
        if (err.name === "AbortError") return;
        setSessionsError("Network error while loading scheduling sessions.");
      })
      .finally(() => setSessionsLoading(false));

    return () => controller.abort();
  }, [isOpen]);

  // Sync form on edit/open
  useEffect(() => {
    if (configToEdit) {
      setFormData({
        sessionId:      configToEdit.sessionId != null ? String(configToEdit.sessionId) : "",
        constraintName: configToEdit.constraintName,
        weight:         configToEdit.weight,
        description:    configToEdit.description ?? "",
        isActive:       configToEdit.isActive,
      });
    } else {
      setFormData({ sessionId: "", constraintName: "", weight: 1.0, description: "", isActive: true });
    }
    setError(null);
  }, [configToEdit, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
      const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
      const token = match ? match[2] : "";
      const role  = localStorage.getItem("role") || "ADMIN";

      const sessionIdValue = formData.sessionId === "" ? null : Number(formData.sessionId);

      const url    = isEdit ? `/api/soft-constraint-configs?id=${configToEdit!.configId}` : "/api/soft-constraint-configs";
      const method = isEdit ? "PUT" : "POST";

      const payload: Record<string, unknown> = isEdit
        ? {
            constraintName: formData.constraintName.trim(),
            weight:         Number(formData.weight),
            description:    formData.description.trim() || null,
            isActive:       formData.isActive,
          }
        : {
            sessionId:      sessionIdValue,
            constraintName: formData.constraintName.trim(),
            weight:         Number(formData.weight),
            description:    formData.description.trim() || null,
            isActive:       formData.isActive,
          };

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
        throw new Error(resData.message || "Failed to save configuration.");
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
            {isEdit ? "Edit Constraint Configuration" : "Create Constraint Configuration"}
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

          {sessionsError && (
            <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-100 text-amber-700 text-[12px] font-medium rounded-xl">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{sessionsError}</span>
            </div>
          )}

          {/* Session selector — disabled on edit (identity field) */}
          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Scheduling Session
            </label>
            {canChangeSession ? (
              <select
                value={formData.sessionId}
                disabled={sessionsLoading}
                onChange={(e) => setFormData({ ...formData, sessionId: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all disabled:bg-gray-50 disabled:text-gray-400"
              >
                <option value="">Global Template (no session)</option>
                {sessions.map((s) => (
                  <option key={s.sessionId} value={s.sessionId}>
                    Session #{s.sessionId} — {s.term?.label ?? "?"} [{s.status}]
                  </option>
                ))}
              </select>
            ) : (
              <div className="w-full px-4 py-2.5 rounded-xl border border-gray-100 bg-gray-50 text-[13px] font-medium text-gray-500">
                {configToEdit?.sessionId != null
                  ? `Session #${configToEdit.sessionId}`
                  : "Global Template"}
                <span className="text-[11px] text-gray-400 ml-2">(cannot be changed)</span>
              </div>
            )}
            <p className="text-[11px] text-gray-400 mt-1.5">
              Leave blank to set a global default used by all sessions.
            </p>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Constraint Name *
            </label>
            <input
              type="text"
              required
              placeholder="e.g., prefer_morning, avoid_consecutive"
              value={formData.constraintName}
              onChange={(e) => setFormData({ ...formData, constraintName: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Weight (0–100) *
            </label>
            <input
              type="number"
              required
              min={0}
              max={100}
              step={0.01}
              value={formData.weight}
              onChange={(e) => setFormData({ ...formData, weight: Number(e.target.value) })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
            <p className="text-[11px] text-gray-400 mt-1.5">
              0 = disabled · 1 = default · higher = more strictly enforced
            </p>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Description <span className="text-gray-400 font-normal normal-case">(optional)</span>
            </label>
            <input
              type="text"
              placeholder="Describe when this constraint applies"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
          </div>

          <div className="flex items-center gap-3 px-4 py-3 rounded-xl border border-gray-200 cursor-pointer hover:border-[#3B96FF] transition-all">
            <input
              id="isActive"
              type="checkbox"
              checked={formData.isActive}
              onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
              className="w-4 h-4 accent-[#3B96FF]"
            />
            <label htmlFor="isActive" className="text-[13px] font-bold text-gray-700 cursor-pointer">
              Active
              <span className="text-[11px] text-gray-400 font-normal ml-2">
                Inactive constraints are ignored by the generator
              </span>
            </label>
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
              disabled={submitting || (sessionsLoading && !isEdit)}
              className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] shadow-[0_4px_12px_rgba(59,150,255,0.15)] transition-all flex items-center gap-2 disabled:bg-blue-300 disabled:cursor-not-allowed"
            >
              {submitting ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>{isEdit ? "Save Changes" : "Create Config"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}