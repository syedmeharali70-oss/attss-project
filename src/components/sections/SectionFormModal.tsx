"use client";

/**
 * src/components/sections/SectionFormModal.tsx
 *
 * Create/Edit modal for Section records.
 *
 * Milestone 2 (Planning redesign) changes:
 *   - Added an optional Term dropdown so a section can be tagged with
 *     the academic term it belongs to. This is what lets a Scheduling
 *     Session's planning step know which sections to include, instead
 *     of falling back to "all active sections."
 *
 * Uses apiFetch (HttpOnly cookie auth) — the project's established
 * standard since the Phase 2 auth migration.
 */

import React, { useState, useEffect, useRef } from "react";
import { X, Loader2, Plus, AlertCircle } from "lucide-react";
import { apiFetch } from "@/lib/apiFetch";

interface CurriculumOption {
  curriculumId:  number;
  versionLabel:  string;
  isActive:      boolean;
  program?: {
    name:           string;
    code:           string;
    totalSemesters: number;
  };
}

// NEW (Planning redesign, Milestone 2)
interface TermOption {
  termId:    number;
  label:     string;
  isCurrent: boolean;
}

interface Section {
  sectionId:      number;
  curriculumId:   number;
  semesterNumber: number;
  sectionLabel:   string;
  enrollmentCount: number;
  shift:          "MORNING" | "EVENING";
  termId:         number | null;   // NEW (Milestone 2)
  isActive:       boolean;
  curriculum?: {
    curriculumId: number;
    versionLabel: string;
    program?: { name: string; code: string; totalSemesters: number };
  };
  term?: { termId: number; label: string; isCurrent: boolean } | null;  // NEW (Milestone 2)
}

interface SectionFormModalProps {
  isOpen:        boolean;
  onClose:       () => void;
  onSuccess:     () => void;
  sectionToEdit?: Section | null;
}

export default function SectionFormModal({
  isOpen,
  onClose,
  onSuccess,
  sectionToEdit,
}: SectionFormModalProps) {
  const [formData, setFormData] = useState({
    curriculumId:   0,
    semesterNumber: 1,
    sectionLabel:   "",
    enrollmentCount: 30,
    shift:          "MORNING" as "MORNING" | "EVENING",
    termId:         null as number | null,   // NEW (Milestone 2)
  });

  const [curricula,        setCurricula]        = useState<CurriculumOption[]>([]);
  const [curriculaLoading, setCurriculaLoading] = useState(false);
  const [curriculaError,   setCurriculaError]   = useState<string | null>(null);

  // NEW (Milestone 2) — term options for the dropdown
  const [terms,        setTerms]        = useState<TermOption[]>([]);
  const [termsLoading, setTermsLoading] = useState(false);
  const [termsError,   setTermsError]   = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error,      setError]      = useState<string | null>(null);

  const submitLockRef = useRef(false);

  // Derive totalSemesters from the selected curriculum to build the semester dropdown
  const selectedCurriculum = curricula.find((c) => c.curriculumId === formData.curriculumId);
  const totalSemesters     = selectedCurriculum?.program?.totalSemesters ?? 12;
  const semesterOptions    = Array.from({ length: totalSemesters }, (_, i) => i + 1);

  // Fetch only ACTIVE curricula — matches CurriculumCourse's precedent
  useEffect(() => {
    if (!isOpen) return;

    setCurriculaLoading(true);
    setCurriculaError(null);

    apiFetch("/api/curricula?isActive=true")
      .then((r) => r.json())
      .then((res) => {
        if (res.success && Array.isArray(res.data)) {
          setCurricula(res.data);
        } else {
          setCurriculaError(res.message || "Failed to load curricula.");
        }
      })
      .catch(() => {
        setCurriculaError("Network error while loading curricula.");
      })
      .finally(() => setCurriculaLoading(false));
  }, [isOpen]);

  // NEW (Milestone 2) — fetch academic terms for the dropdown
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

  // Sync form on edit/open
  useEffect(() => {
    if (sectionToEdit) {
      setFormData({
        curriculumId:    sectionToEdit.curriculumId,
        semesterNumber:  sectionToEdit.semesterNumber,
        sectionLabel:    sectionToEdit.sectionLabel,
        enrollmentCount: sectionToEdit.enrollmentCount,
        shift:           sectionToEdit.shift,
        termId:          sectionToEdit.termId ?? null,   // NEW (Milestone 2)
      });
    } else {
      setFormData({
        curriculumId: 0, semesterNumber: 1, sectionLabel: "",
        enrollmentCount: 30, shift: "MORNING", termId: null,
      });
    }
    setError(null);
  }, [sectionToEdit, isOpen]);

  // Reset semesterNumber to 1 if it would exceed the new curriculum's totalSemesters
  const handleCurriculumChange = (id: number) => {
    const selected = curricula.find((c) => c.curriculumId === id);
    const maxSem   = selected?.program?.totalSemesters ?? 12;
    setFormData((prev) => ({
      ...prev,
      curriculumId:   id,
      semesterNumber: prev.semesterNumber > maxSem ? 1 : prev.semesterNumber,
    }));
  };

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    if (!formData.curriculumId) {
      setError("Please select a curriculum.");
      setSubmitting(false);
      submitLockRef.current = false;
      return;
    }

    const url    = sectionToEdit ? `/api/sections?id=${sectionToEdit.sectionId}` : "/api/sections";
    const method = sectionToEdit ? "PUT" : "POST";

    try {
      const payload = {
        curriculumId:    formData.curriculumId,
        semesterNumber:  Number(formData.semesterNumber),
        sectionLabel:    formData.sectionLabel.trim().toUpperCase(),
        enrollmentCount: Number(formData.enrollmentCount),
        shift:           formData.shift,
        termId:          formData.termId,   // NEW (Milestone 2) — may be null
      };

      const response = await apiFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const resData = await response.json();
      if (!response.ok || !resData.success) {
        throw new Error(resData.message || "Failed to save section.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "An error occurred while saving the section.");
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
            {sectionToEdit ? "Edit Section" : "Create New Section"}
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 bg-red-50 border border-red-100 text-red-600 text-[12px] font-medium rounded-xl">
              {error}
            </div>
          )}

          {curriculaError && (
            <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-100 text-amber-700 text-[12px] font-medium rounded-xl">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{curriculaError}</span>
            </div>
          )}

          {/* NEW (Milestone 2): term fetch error — non-blocking, since termId is optional */}
          {termsError && (
            <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-100 text-amber-700 text-[12px] font-medium rounded-xl">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{termsError}</span>
            </div>
          )}

          {/* Curriculum selector */}
          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Curriculum *
            </label>
            <select
              required
              value={formData.curriculumId}
              disabled={curriculaLoading}
              onChange={(e) => handleCurriculumChange(Number(e.target.value))}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all disabled:bg-gray-50 disabled:text-gray-400"
            >
              <option value={0} disabled>
                {curriculaLoading ? "Loading curricula..." : "Select an active curriculum"}
              </option>
              {curricula.map((c) => (
                <option key={c.curriculumId} value={c.curriculumId}>
                  {c.program?.code} — {c.versionLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            {/* Semester — bounded by selected curriculum's totalSemesters */}
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Semester *
              </label>
              <select
                required
                value={formData.semesterNumber}
                disabled={!formData.curriculumId}
                onChange={(e) => setFormData({ ...formData, semesterNumber: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all disabled:bg-gray-50 disabled:text-gray-400"
              >
                {semesterOptions.map((s) => (
                  <option key={s} value={s}>Semester {s}</option>
                ))}
              </select>
            </div>

            {/* Section label */}
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Section Label *
              </label>
              <input
                type="text"
                required
                placeholder="e.g., A, B, C"
                value={formData.sectionLabel}
                onChange={(e) => setFormData({ ...formData, sectionLabel: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            {/* Enrollment count */}
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Enrollment Count *
              </label>
              <input
                type="number"
                required
                min={0}
                value={formData.enrollmentCount}
                onChange={(e) => setFormData({ ...formData, enrollmentCount: Number(e.target.value) })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>

            {/* Shift */}
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Shift
              </label>
              <select
                value={formData.shift}
                onChange={(e) => setFormData({ ...formData, shift: e.target.value as "MORNING" | "EVENING" })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all"
              >
                <option value="MORNING">Morning</option>
                <option value="EVENING">Evening</option>
              </select>
            </div>
          </div>

          {/* NEW (Milestone 2): Term selector — optional, nullable */}
          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Academic Term
            </label>
            <select
              value={formData.termId ?? ""}
              disabled={termsLoading}
              onChange={(e) =>
                setFormData({
                  ...formData,
                  termId: e.target.value === "" ? null : Number(e.target.value),
                })
              }
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all disabled:bg-gray-50 disabled:text-gray-400"
            >
              <option value="">
                {termsLoading ? "Loading terms..." : "No term assigned"}
              </option>
              {terms.map((t) => (
                <option key={t.termId} value={t.termId}>
                  {t.label}{t.isCurrent ? " (Current)" : ""}
                </option>
              ))}
            </select>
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
              disabled={submitting || curriculaLoading}
              className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] shadow-[0_4px_12px_rgba(59,150,255,0.15)] transition-all flex items-center gap-2 disabled:bg-blue-300 disabled:cursor-not-allowed"
            >
              {submitting ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>{sectionToEdit ? "Save Changes" : "Create Section"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}