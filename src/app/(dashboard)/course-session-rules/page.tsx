"use client";

import React, { useState, useEffect, useCallback } from "react";
import CourseSessionRuleFormModal from "@/components/course-session-rules/CourseSessionRuleFormModal";
import { CalendarCog, Plus, Trash2, Edit, AlertCircle } from "lucide-react";

interface CourseSessionRule {
  ruleId:          number;
  courseType:      "pure_theory" | "hybrid" | "pure_practical" | "short_course";
  creditTheory:    number;
  creditLab:       number;
  entryType:       "theory" | "lab" | "tutorial";
  sessionsPerWeek: number;
  durationMins:    number;
  roomTypeRequired: "lecture_hall" | "lab" | "seminar_room" | "any";
  notes:           string | null;
}

const COURSE_TYPE_LABELS: Record<string, string> = {
  pure_theory:    "Pure Theory",
  hybrid:         "Hybrid",
  pure_practical: "Pure Practical",
  short_course:   "Short Course",
};

const COURSE_TYPE_COLORS: Record<string, string> = {
  pure_theory:    "bg-blue-50 text-blue-600 border-blue-100",
  hybrid:         "bg-purple-50 text-purple-600 border-purple-100",
  pure_practical: "bg-orange-50 text-orange-600 border-orange-100",
  short_course:   "bg-gray-50 text-gray-600 border-gray-100",
};

const ENTRY_TYPE_LABELS: Record<string, string> = {
  theory:   "Theory",
  lab:      "Lab",
  tutorial: "Tutorial",
};

const ENTRY_TYPE_COLORS: Record<string, string> = {
  theory:   "bg-sky-50 text-sky-600 border-sky-100",
  lab:      "bg-amber-50 text-amber-600 border-amber-100",
  tutorial: "bg-emerald-50 text-emerald-600 border-emerald-100",
};

const ROOM_TYPE_LABELS: Record<string, string> = {
  lecture_hall: "Lecture Hall",
  lab:          "Lab",
  seminar_room: "Seminar Room",
  any:          "Any",
};

export default function CourseSessionRulesPage() {
  const [rules,       setRules]       = useState<CourseSessionRule[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [fetchError,  setFetchError]  = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedRule, setSelectedRule] = useState<CourseSessionRule | null>(null);

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const fetchRules = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch("/api/course-session-rules", {
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
      });

      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setRules(result.data);
      } else {
        setRules([]);
        setFetchError(result.message || "Failed to load course session rules.");
      }
    } catch (err) {
      console.error("Failed to fetch course session rules", err);
      setRules([]);
      setFetchError("Network error while loading course session rules.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRules();
  }, [fetchRules]);

  const handleDelete = async (ruleId: number) => {
    if (!confirm("Delete this session rule? The generator will be unable to schedule courses that matched this rule. This cannot be undone.")) return;
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/course-session-rules?id=${ruleId}`, {
        method:  "DELETE",
        headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchRules();
      } else {
        alert(result.message || "Unable to delete this rule.");
      }
    } catch {
      alert("Network error while deleting the rule.");
    }
  };

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <CalendarCog size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Course Session Rules</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Define session frequency, duration, and room requirements per course type
            </p>
          </div>
        </div>
        <button
          onClick={() => { setSelectedRule(null); setIsModalOpen(true); }}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
        >
          <Plus size={16} />
          <span>Create Rule</span>
        </button>
      </div>

      {fetchError && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl text-[12px] font-medium bg-red-50 text-red-600 border border-red-100">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>{fetchError}</span>
        </div>
      )}

      {/* Table */}
      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-gray-950">Session Rule Registry</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Total Rules: {rules.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading session rules...
          </div>
        ) : rules.length === 0 && !fetchError ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No session rules defined. Create one to enable timetable generation.
          </div>
        ) : rules.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Course Type</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Credits</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Entry</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Sessions/Wk</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Duration</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Room</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {rules.map((rule) => (
                  <tr key={rule.ruleId} className="hover:bg-gray-50/60 transition-colors group">
                    <td className="py-3.5 px-4">
                      <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border inline-block ${COURSE_TYPE_COLORS[rule.courseType] ?? ""}`}>
                        {COURSE_TYPE_LABELS[rule.courseType] ?? rule.courseType}
                      </span>
                      {rule.notes && (
                        <span className="block text-[11px] text-gray-400 font-normal mt-0.5 max-w-[160px] truncate" title={rule.notes}>
                          {rule.notes}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-medium">
                        {rule.creditTheory}T
                        {rule.creditLab > 0 && ` + ${rule.creditLab}L`}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border inline-block ${ENTRY_TYPE_COLORS[rule.entryType] ?? ""}`}>
                        {ENTRY_TYPE_LABELS[rule.entryType] ?? rule.entryType}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {rule.sessionsPerWeek}×/wk
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {rule.durationMins} min
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-600 font-medium">
                        {ROOM_TYPE_LABELS[rule.roomTypeRequired] ?? rule.roomTypeRequired}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-1">
                      <button
                        onClick={() => { setSelectedRule(rule); setIsModalOpen(true); }}
                        className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Edit size={15} />
                      </button>
                      <button
                        onClick={() => handleDelete(rule.ruleId)}
                        className="p-1.5 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      <CourseSessionRuleFormModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setSelectedRule(null); }}
        onSuccess={fetchRules}
        ruleToEdit={selectedRule}
      />
    </div>
  );
}