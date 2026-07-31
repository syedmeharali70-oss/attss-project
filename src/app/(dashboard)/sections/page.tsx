"use client";

/**
 * src/app/(dashboard)/sections/page.tsx
 *
 * Sections management page.
 *
 * Milestone 2 (Planning redesign) changes:
 *   - Added a Term column showing which academic term each section
 *     belongs to (or "No Term" for sections with no term set).
 *
 * Uses apiFetch (HttpOnly cookie auth) — the project's established
 * standard since the Phase 2 auth migration.
 */

import React, { useState, useEffect, useCallback } from "react";
import SectionFormModal from "@/components/sections/SectionFormModal";
import CloneSectionsModal from "@/components/sections/CloneSectionsModal";
import { Layers, Plus, Copy, Trash2, Edit, AlertCircle, CheckCircle2 } from "lucide-react";
import { apiFetch } from "@/lib/apiFetch";

interface Section {
  sectionId:       number;
  curriculumId:    number;
  semesterNumber:  number;
  sectionLabel:    string;
  enrollmentCount: number;
  shift:           "MORNING" | "EVENING";
  termId:          number | null;   // NEW (Milestone 2)
  isActive:        boolean;
  curriculum?: {
    curriculumId: number;
    versionLabel: string;
    program?: { name: string; code: string; totalSemesters: number };
  };
  term?: { termId: number; label: string; isCurrent: boolean } | null;  // NEW (Milestone 2)
  _count?: {
    timetableEntries:         number;
    sectionCourseAssignments: number;
  };
}

const SHIFT_COLORS: Record<string, string> = {
  MORNING: "bg-amber-50 text-amber-600 border-amber-100",
  EVENING: "bg-purple-50 text-purple-600 border-purple-100",
};

export default function SectionsPage() {
  const [sections,        setSections]        = useState<Section[]>([]);
  const [loading,         setLoading]         = useState(true);
  const [fetchError,      setFetchError]      = useState<string | null>(null);
  const [isModalOpen,     setIsModalOpen]     = useState(false);
  const [selectedSection, setSelectedSection] = useState<Section | null>(null);

  // Clone Sections modal + toast (separate from fetchError above, which is
  // for the initial page-load fetch, not for clone-specific feedback)
  const [isCloneModalOpen, setIsCloneModalOpen] = useState(false);
  const [cloneToast, setCloneToast] = useState<{ type: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    if (!cloneToast) return;
    const timer = setTimeout(() => setCloneToast(null), 5000);
    return () => clearTimeout(timer);
  }, [cloneToast]);

  const fetchSections = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res    = await apiFetch("/api/sections");
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setSections(result.data);
      } else {
        setSections([]);
        setFetchError(result.message || "Failed to load sections.");
      }
    } catch (err) {
      console.error("Failed to fetch sections", err);
      setSections([]);
      setFetchError("Network error while loading sections.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSections();
  }, [fetchSections]);

  const toggleActive = async (section: Section) => {
    try {
      const res = await apiFetch(`/api/sections?id=${section.sectionId}`, {
        method:  "PUT",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ isActive: !section.isActive }),
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchSections();
      } else {
        alert(result.message || "Failed to update section status.");
      }
    } catch {
      alert("Network error while updating section status.");
    }
  };

  const handleDelete = async (sectionId: number) => {
    if (!confirm("Delete this section? This cannot be undone.")) return;
    try {
      const res = await apiFetch(`/api/sections?id=${sectionId}`, {
        method: "DELETE",
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchSections();
      } else {
        alert(result.message || "Unable to delete this section.");
      }
    } catch {
      alert("Network error while deleting the section.");
    }
  };

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <Layers size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Sections</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Manage academic sections per curriculum and semester
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsCloneModalOpen(true)}
            className="bg-white text-gray-700 text-[13px] font-bold px-4 py-2.5 rounded-xl border border-gray-200 hover:bg-gray-50 transition-all flex items-center gap-2"
          >
            <Copy size={16} />
            <span>Clone Sections</span>
          </button>
          <button
            onClick={() => { setSelectedSection(null); setIsModalOpen(true); }}
            className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
          >
            <Plus size={16} />
            <span>Create Section</span>
          </button>
        </div>
      </div>

      {/* Clone Sections success/error toast */}
      {cloneToast && (
        <div
          className={`flex items-start gap-2.5 p-3.5 rounded-xl text-[12px] font-medium border ${
            cloneToast.type === "success"
              ? "bg-emerald-50 text-emerald-600 border-emerald-100"
              : "bg-red-50 text-red-600 border-red-100"
          }`}
        >
          {cloneToast.type === "success"
            ? <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
            : <AlertCircle size={16} className="shrink-0 mt-0.5" />}
          <span>{cloneToast.message}</span>
        </div>
      )}

      {fetchError && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl text-[12px] font-medium bg-red-50 text-red-600 border border-red-100">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>{fetchError}</span>
        </div>
      )}

      {/* Table */}
      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-gray-950">Section Registry</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Total Sections: {sections.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading sections...
          </div>
        ) : sections.length === 0 && !fetchError ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No sections found. Create one to get started.
          </div>
        ) : sections.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Section</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Curriculum</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Term</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Semester</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Shift</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Enrollment</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Status</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {sections.map((sec) => (
                  <tr key={sec.sectionId} className="hover:bg-gray-50/60 transition-colors group">
                    <td className="py-3.5 px-4">
                      <span className="text-[#3B96FF] font-bold text-[14px] block">
                        {sec.curriculum?.program?.code ?? "—"}-{sec.semesterNumber}{sec.sectionLabel}
                      </span>
                      <span className="text-[11px] text-gray-400 block font-normal">ID #{sec.sectionId}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="text-[12px] font-bold text-gray-700 block">
                        {sec.curriculum?.program?.code ?? "—"} {sec.curriculum?.versionLabel ?? ""}
                      </span>
                      <span className="text-[11px] text-gray-400 font-normal">
                        {sec.curriculum?.program?.name ?? "—"}
                      </span>
                    </td>
                    {/* NEW (Milestone 2): Term column */}
                    <td className="py-3.5 px-4">
                      {sec.term ? (
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1
                                         bg-[#EEF5FF] text-[#3B96FF] border border-[#DCEBFF]">
                          {sec.term.label}
                          {sec.term.isCurrent && (
                            <span className="text-[9px] font-bold uppercase tracking-wide text-emerald-600">
                              • Current
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-gray-400 italic">
                          No Term
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        Sem {sec.semesterNumber}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border inline-block ${SHIFT_COLORS[sec.shift] ?? ""}`}>
                        {sec.shift === "MORNING" ? "Morning" : "Evening"}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {sec.enrollmentCount}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button onClick={() => toggleActive(sec)}>
                        {sec.isActive ? (
                          <span className="text-emerald-600 bg-emerald-50 border border-emerald-100 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center justify-center max-w-[75px] mx-auto">
                            Active
                          </span>
                        ) : (
                          <span className="text-red-500 bg-red-50 border border-red-100 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center justify-center max-w-[75px] mx-auto">
                            Inactive
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-1">
                      <button
                        onClick={() => { setSelectedSection(sec); setIsModalOpen(true); }}
                        className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Edit size={15} />
                      </button>
                      <button
                        onClick={() => handleDelete(sec.sectionId)}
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

      <SectionFormModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setSelectedSection(null); }}
        onSuccess={fetchSections}
        sectionToEdit={selectedSection}
      />

      <CloneSectionsModal
        isOpen={isCloneModalOpen}
        onClose={() => setIsCloneModalOpen(false)}
        onSuccess={(sectionsCloned) => {
          setCloneToast({
            type:    "success",
            message: `Successfully cloned ${sectionsCloned} section${sectionsCloned !== 1 ? "s" : ""} to the target term.`,
          });
          fetchSections();
        }}
      />
    </div>
  );
}