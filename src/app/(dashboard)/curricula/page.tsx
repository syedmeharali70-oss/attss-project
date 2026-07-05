"use client";

import React, { useState, useEffect, useCallback } from "react";
import CurriculumFormModal from "@/components/curricula/CurriculumFormModal";
import { GraduationCap, Plus, Trash2, Edit } from "lucide-react";

interface Curriculum {
  curriculumId:  number;
  programId:     number;
  versionLabel:  string;
  effectiveFrom: string | null;
  isActive:      boolean;
  program?: {
    programId: number;
    name:      string;
    code:      string;
  };
  _count?: {
    sections:          number;
    curriculumCourses: number;
  };
}

export default function CurriculaPage() {
  const [curricula,          setCurricula]          = useState<Curriculum[]>([]);
  const [loading,            setLoading]            = useState(true);
  const [isModalOpen,        setIsModalOpen]        = useState(false);
  const [selectedCurriculum, setSelectedCurriculum] = useState<Curriculum | null>(null);

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const fetchCurricula = useCallback(async () => {
    setLoading(true);
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch("/api/curricula", {
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
      });

      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setCurricula(result.data);
      } else {
        setCurricula([]);
      }
    } catch (err) {
      console.error("Failed to fetch curricula", err);
      setCurricula([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCurricula();
  }, [fetchCurricula]);

  const toggleActive = async (curriculum: Curriculum) => {
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/curricula?id=${curriculum.curriculumId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
        body: JSON.stringify({ isActive: !curriculum.isActive }),
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchCurricula();
      } else {
        alert(result.message || "Failed to update curriculum status.");
      }
    } catch {
      alert("Network error while updating curriculum status.");
    }
  };

  const handleDelete = async (curriculumId: number) => {
    if (!confirm("Delete this curriculum? This cannot be undone.")) return;
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/curricula?id=${curriculumId}`, {
        method:  "DELETE",
        headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchCurricula();
      } else {
        alert(result.message || "Unable to delete this curriculum.");
      }
    } catch {
      alert("Network error while deleting the curriculum.");
    }
  };

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <GraduationCap size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Curricula</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Manage curriculum versions for each program
            </p>
          </div>
        </div>
        <button
          onClick={() => { setSelectedCurriculum(null); setIsModalOpen(true); }}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
        >
          <Plus size={16} />
          <span>Create Curriculum</span>
        </button>
      </div>

      {/* Table */}
      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-gray-950">Curriculum Registry</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Total: {curricula.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading curricula...
          </div>
        ) : curricula.length === 0 ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No curricula found. Create one to get started.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Version</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Program</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Effective From</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Sections</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Courses</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Status</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {curricula.map((cur) => (
                  <tr key={cur.curriculumId} className="hover:bg-gray-50/60 transition-colors group">
                    <td className="py-3.5 px-4">
                      <span className="text-[#3B96FF] font-bold text-[14px] block">
                        {cur.versionLabel}
                      </span>
                      <span className="text-[11px] text-gray-400 font-normal">ID #{cur.curriculumId}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="text-[12px] font-bold text-gray-700 block">
                        {cur.program?.code ?? "—"}
                      </span>
                      <span className="text-[11px] text-gray-400 font-normal">
                        {cur.program?.name ?? "—"}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-600 font-medium">
                        {cur.effectiveFrom ? cur.effectiveFrom.slice(0, 10) : "—"}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {cur._count?.sections ?? 0}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {cur._count?.curriculumCourses ?? 0}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button onClick={() => toggleActive(cur)}>
                        {cur.isActive ? (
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
                        onClick={() => { setSelectedCurriculum(cur); setIsModalOpen(true); }}
                        className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Edit size={15} />
                      </button>
                      <button
                        onClick={() => handleDelete(cur.curriculumId)}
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
        )}
      </div>

      <CurriculumFormModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setSelectedCurriculum(null); }}
        onSuccess={fetchCurricula}
        curriculumToEdit={selectedCurriculum}
      />
    </div>
  );
}