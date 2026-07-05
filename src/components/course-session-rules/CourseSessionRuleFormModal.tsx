"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { X, Loader2, Plus } from "lucide-react";

interface CourseSessionRule {
  ruleId:           number;
  courseType:       "pure_theory" | "hybrid" | "pure_practical" | "short_course";
  creditTheory:     number;
  creditLab:        number;
  entryType:        "theory" | "lab" | "tutorial";
  sessionsPerWeek:  number;
  durationMins:     number;
  roomTypeRequired: "lecture_hall" | "lab" | "seminar_room" | "any";
  notes:            string | null;
}

interface CourseSessionRuleFormModalProps {
  isOpen:      boolean;
  onClose:     () => void;
  onSuccess:   () => void;
  ruleToEdit?: CourseSessionRule | null;
}

// ─── Static option lists ────────────────────────────────────────────────────

const ALL_ENTRY_TYPES = [
  { value: "theory",   label: "Theory Session" },
  { value: "lab",      label: "Lab Session" },
  { value: "tutorial", label: "Tutorial Session" },
] as const;

const ALL_ROOM_TYPES = [
  { value: "any",          label: "Any Room" },
  { value: "lecture_hall", label: "Lecture Hall" },
  { value: "lab",          label: "Lab" },
  { value: "seminar_room", label: "Seminar Room" },
] as const;

const COURSE_TYPE_OPTIONS = [
  { value: "pure_theory",    label: "Pure Theory" },
  { value: "hybrid",         label: "Hybrid (Theory + Lab)" },
  { value: "pure_practical", label: "Pure Practical" },
  { value: "short_course",   label: "Short Course" },
] as const;

// ─── Derived allowed options per course type ────────────────────────────────

const ALLOWED_ENTRY_TYPES: Record<CourseSessionRule["courseType"], ReadonlyArray<"theory" | "lab" | "tutorial">> = {
  pure_theory:    ["theory", "tutorial"],
  hybrid:         ["theory", "lab", "tutorial"],
  pure_practical: ["lab"],
  short_course:   ["theory"],
};

const ALLOWED_ROOM_TYPES: Record<CourseSessionRule["courseType"], ReadonlyArray<"any" | "lecture_hall" | "lab" | "seminar_room">> = {
  pure_theory:    ["any", "lecture_hall", "seminar_room"],
  hybrid:         ["any", "lecture_hall", "lab", "seminar_room"],
  pure_practical: ["lab"],
  short_course:   ["any", "lecture_hall", "seminar_room"],
};

// ─── Static helper text ─────────────────────────────────────────────────────

const COURSE_TYPE_HELP: Record<CourseSessionRule["courseType"], string> = {
  pure_theory:    "Theory-only course. Lab credits are not allowed.",
  hybrid:         "Supports both theory and laboratory sessions.",
  pure_practical: "Laboratory-only course. Theory credits are not allowed.",
  short_course:   "Compact theory-based course. Lab credits are not allowed.",
};

const ROOM_TYPE_HELP: Record<CourseSessionRule["roomTypeRequired"], string> = {
  lab:          "Generator will only assign laboratory rooms.",
  lecture_hall: "Generator will prioritize lecture halls.",
  seminar_room: "Generator will prioritize seminar rooms.",
  any:          "Generator may use any compatible room.",
};

const ENTRY_TYPE_LABELS: Record<CourseSessionRule["entryType"], string> = {
  theory:   "Theory",
  lab:      "Lab",
  tutorial: "Tutorial",
};

const ROOM_TYPE_LABELS: Record<CourseSessionRule["roomTypeRequired"], string> = {
  any:          "Any Room",
  lecture_hall: "Lecture Hall",
  lab:          "Lab",
  seminar_room: "Seminar Room",
};

const COURSE_TYPE_LABELS: Record<CourseSessionRule["courseType"], string> = {
  pure_theory:    "Pure Theory",
  hybrid:         "Hybrid",
  pure_practical: "Pure Practical",
  short_course:   "Short Course",
};

// ────────────────────────────────────────────────────────────────────────────

export default function CourseSessionRuleFormModal({
  isOpen,
  onClose,
  onSuccess,
  ruleToEdit,
}: CourseSessionRuleFormModalProps) {
  const [formData, setFormData] = useState({
    courseType:       "pure_theory" as CourseSessionRule["courseType"],
    creditTheory:     3,
    creditLab:        0,
    entryType:        "theory" as CourseSessionRule["entryType"],
    sessionsPerWeek:  3,
    durationMins:     50,
    roomTypeRequired: "any" as CourseSessionRule["roomTypeRequired"],
    notes:            "",
  });

  const [submitting, setSubmitting] = useState(false);
  const [error,      setError]      = useState<string | null>(null);

  const submitLockRef = useRef(false);

  // ── Derived display state ─────────────────────────────────────────────────

  const isPractical = formData.courseType === "pure_practical";
  const isTheory    = formData.courseType === "pure_theory" || formData.courseType === "short_course";

  // Filtered option lists for the current course type
  const allowedEntryTypes = useMemo(
    () => ALL_ENTRY_TYPES.filter((o) => (ALLOWED_ENTRY_TYPES[formData.courseType] as ReadonlyArray<string>).includes(o.value)),
    [formData.courseType]
  );

  const allowedRoomTypes = useMemo(
    () => ALL_ROOM_TYPES.filter((o) => (ALLOWED_ROOM_TYPES[formData.courseType] as ReadonlyArray<string>).includes(o.value)),
    [formData.courseType]
  );

  // Lock dropdowns when only one valid option exists
  const entryTypeLocked  = allowedEntryTypes.length === 1;
  const roomTypeLocked   = allowedRoomTypes.length === 1;

  // ── Course type change — auto-adjust dependent fields ─────────────────────
  const handleCourseTypeChange = (type: CourseSessionRule["courseType"]) => {
    const defaultEntryType  = ALLOWED_ENTRY_TYPES[type][0];
    const defaultRoomType   = ALLOWED_ROOM_TYPES[type][0];

    setFormData((prev) => ({
      ...prev,
      courseType:       type,
      creditTheory:     type === "pure_practical" ? 0 : (type === "short_course" ? 2 : prev.creditTheory),
      creditLab:        (type === "pure_theory" || type === "short_course") ? 0 : prev.creditLab,
      // Keep the existing entryType if it is still valid, otherwise reset to the first allowed option
      entryType:        (ALLOWED_ENTRY_TYPES[type] as ReadonlyArray<string>).includes(prev.entryType)
                          ? prev.entryType
                          : defaultEntryType,
      // Keep the existing roomTypeRequired if it is still valid, otherwise reset
      roomTypeRequired: (ALLOWED_ROOM_TYPES[type] as ReadonlyArray<string>).includes(prev.roomTypeRequired)
                          ? prev.roomTypeRequired
                          : defaultRoomType,
    }));
  };

  // ── Sync form on edit/open ────────────────────────────────────────────────
  useEffect(() => {
    if (ruleToEdit) {
      setFormData({
        courseType:       ruleToEdit.courseType,
        creditTheory:     ruleToEdit.creditTheory,
        creditLab:        ruleToEdit.creditLab,
        entryType:        ruleToEdit.entryType,
        sessionsPerWeek:  ruleToEdit.sessionsPerWeek,
        durationMins:     ruleToEdit.durationMins,
        roomTypeRequired: ruleToEdit.roomTypeRequired,
        notes:            ruleToEdit.notes ?? "",
      });
    } else {
      setFormData({
        courseType: "pure_theory", creditTheory: 3, creditLab: 0,
        entryType: "theory", sessionsPerWeek: 3, durationMins: 50,
        roomTypeRequired: "any", notes: "",
      });
    }
    setError(null);
  }, [ruleToEdit, isOpen]);

  if (!isOpen) return null;

  // ── Submit ────────────────────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    const url    = ruleToEdit ? `/api/course-session-rules?id=${ruleToEdit.ruleId}` : "/api/course-session-rules";
    const method = ruleToEdit ? "PUT" : "POST";

    try {
      const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
      const token = match ? match[2] : "";
      const role  = localStorage.getItem("role") || "ADMIN";

      const payload: Record<string, unknown> = {
        courseType:       formData.courseType,
        creditTheory:     Number(formData.creditTheory),
        creditLab:        Number(formData.creditLab),
        entryType:        formData.entryType,
        sessionsPerWeek:  Number(formData.sessionsPerWeek),
        durationMins:     Number(formData.durationMins),
        roomTypeRequired: formData.roomTypeRequired,
      };

      if (formData.notes.trim()) {
        payload.notes = formData.notes.trim();
      } else if (ruleToEdit) {
        payload.notes = null;
      }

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
        throw new Error(resData.message || "Failed to save course session rule.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "An error occurred while saving the rule.");
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">

        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <h3 className="text-[14px] font-bold text-gray-950">
            {ruleToEdit ? "Edit Session Rule" : "Create Session Rule"}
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

          {/* ── Course Type ── */}
          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Course Type *
            </label>
            <select
              required
              value={formData.courseType}
              onChange={(e) => handleCourseTypeChange(e.target.value as CourseSessionRule["courseType"])}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all"
            >
              {COURSE_TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            {/* UX: dynamic helper text for the selected course type */}
            <p className="text-[11px] text-gray-400 mt-1.5 font-medium">
              {COURSE_TYPE_HELP[formData.courseType]}
            </p>
          </div>

          {/* ── Entry Type (filtered) ── */}
          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Entry Type *
            </label>
            <select
              required
              value={formData.entryType}
              disabled={entryTypeLocked}
              onChange={(e) => setFormData({ ...formData, entryType: e.target.value as CourseSessionRule["entryType"] })}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed"
            >
              {/* Only the valid options for this course type are rendered */}
              {allowedEntryTypes.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            {entryTypeLocked && (
              <p className="text-[11px] text-gray-400 mt-1.5 font-medium">
                Only one entry type is valid for this course type.
              </p>
            )}
          </div>

          {/* ── Credits ── */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Theory Credits *
              </label>
              <input
                type="number"
                required
                min={0}
                max={6}
                value={formData.creditTheory}
                disabled={isPractical}
                onChange={(e) => setFormData({ ...formData, creditTheory: Number(e.target.value) })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800 disabled:bg-gray-50 disabled:text-gray-400"
              />
              {isPractical && (
                <p className="text-[11px] text-gray-400 mt-1">Locked to 0 for pure practical</p>
              )}
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Lab Credits *
              </label>
              <input
                type="number"
                required
                min={0}
                max={6}
                value={formData.creditLab}
                disabled={isTheory}
                onChange={(e) => setFormData({ ...formData, creditLab: Number(e.target.value) })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800 disabled:bg-gray-50 disabled:text-gray-400"
              />
              {isTheory && (
                <p className="text-[11px] text-gray-400 mt-1">Locked to 0 for theory/short course</p>
              )}
            </div>
          </div>

          {/* ── Scheduling parameters ── */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Sessions / Week *
              </label>
              <input
                type="number"
                required
                min={1}
                max={10}
                value={formData.sessionsPerWeek}
                onChange={(e) => setFormData({ ...formData, sessionsPerWeek: Number(e.target.value) })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Duration (mins) *
              </label>
              <input
                type="number"
                required
                min={30}
                max={300}
                step={5}
                value={formData.durationMins}
                onChange={(e) => setFormData({ ...formData, durationMins: Number(e.target.value) })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
          </div>

          {/* ── Room Type (filtered) ── */}
          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Room Type Required *
            </label>
            <select
              required
              value={formData.roomTypeRequired}
              disabled={roomTypeLocked}
              onChange={(e) => setFormData({ ...formData, roomTypeRequired: e.target.value as CourseSessionRule["roomTypeRequired"] })}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed"
            >
              {/* Only the valid room types for this course type are rendered */}
              {allowedRoomTypes.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            {/* UX: dynamic helper text for the selected room type */}
            <p className="text-[11px] text-gray-400 mt-1.5 font-medium">
              {ROOM_TYPE_HELP[formData.roomTypeRequired]}
            </p>
          </div>

          {/* ── Notes ── */}
          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Notes <span className="text-gray-400 font-normal normal-case">(optional)</span>
            </label>
            <textarea
              rows={2}
              placeholder="e.g., Standard 50-min theory session for 3-credit courses"
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800 resize-none"
            />
          </div>

          {/* ── Live Scheduling Preview card ── */}
          <div className="rounded-xl border border-[#E6F2FF] bg-[#F5F9FF] p-4 space-y-2">
            <p className="text-[11px] font-bold text-[#3B96FF] uppercase tracking-wider mb-2">
              Scheduling Preview
            </p>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-[12px]">
              <span className="text-gray-400 font-medium">Course Type</span>
              <span className="text-gray-700 font-bold">{COURSE_TYPE_LABELS[formData.courseType]}</span>

              <span className="text-gray-400 font-medium">Credits</span>
              <span className="text-gray-700 font-bold">
                {formData.creditTheory}T
                {formData.creditLab > 0 && ` + ${formData.creditLab}L`}
              </span>

              <span className="text-gray-400 font-medium">Entry Type</span>
              <span className="text-gray-700 font-bold">{ENTRY_TYPE_LABELS[formData.entryType]}</span>

              <span className="text-gray-400 font-medium">Sessions/week</span>
              <span className="text-gray-700 font-bold">{formData.sessionsPerWeek} session{formData.sessionsPerWeek !== 1 ? "s" : ""}/week</span>

              <span className="text-gray-400 font-medium">Session length</span>
              <span className="text-gray-700 font-bold">{formData.durationMins} minutes</span>

              <span className="text-gray-400 font-medium">Preferred Room</span>
              <span className="text-gray-700 font-bold">{ROOM_TYPE_LABELS[formData.roomTypeRequired]}</span>
            </div>
          </div>

          {/* ── Footer buttons ── */}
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
              disabled={submitting}
              className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] shadow-[0_4px_12px_rgba(59,150,255,0.15)] transition-all flex items-center gap-2 disabled:bg-blue-300 disabled:cursor-not-allowed"
            >
              {submitting ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>{ruleToEdit ? "Save Changes" : "Create Rule"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}