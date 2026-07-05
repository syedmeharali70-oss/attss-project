"use client";

import React, { useState, useEffect, useCallback } from "react";
import AcademicTermFormModal from "@/components/academic-terms/AcademicTermFormModal";
import { CalendarDays, Plus, Trash2, Edit, AlertCircle } from "lucide-react";

interface AcademicTerm {
  termId:    number;
  label:     string;
  startDate: string;
  endDate:   string;
  isCurrent: boolean;
  createdAt: string;
  _count?: {
    schedulingSessions:  number;
    publishedTimetables: number;
  };
}

function formatDate(iso: string): string {
  return iso.slice(0, 10);
}

export default function AcademicTermsPage() {
  const [terms,        setTerms]        = useState<AcademicTerm[]>([]);
  const [loading,      setLoading]      = useState(true);
  const [fetchError,   setFetchError]   = useState<string | null>(null);
  const [isModalOpen,  setIsModalOpen]  = useState(false);
  const [selectedTerm, setSelectedTerm] = useState<AcademicTerm | null>(null);

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const fetchTerms = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch("/api/academic-terms", {
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
      });

      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setTerms(result.data);
      } else {
        setTerms([]);
        setFetchError(result.message || "Failed to load academic terms.");
      }
    } catch (err) {
      console.error("Failed to fetch academic terms", err);
      setTerms([]);
      setFetchError("Network error while loading academic terms.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTerms();
  }, [fetchTerms]);

  const toggleCurrent = async (term: AcademicTerm) => {
    // Toggles isCurrent in both directions. The schema and API both support
    // zero current terms (all terms inactive), consistent with how the
    // Curriculum module allows zero active curricula per program.
    // When activating, the API atomically clears all other current terms.
    // When deactivating, the term simply becomes inactive with no side effects.
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/academic-terms?id=${term.termId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
        body: JSON.stringify({ isCurrent: !term.isCurrent }),
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchTerms();
      } else {
        alert(result.message || "Failed to update term status.");
      }
    } catch {
      alert("Network error while updating term status.");
    }
  };

  const handleDelete = async (termId: number) => {
    if (!confirm("Delete this academic term? This cannot be undone.")) return;
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/academic-terms?id=${termId}`, {
        method:  "DELETE",
        headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchTerms();
      } else {
        alert(result.message || "Unable to delete this term.");
      }
    } catch {
      alert("Network error while deleting the term.");
    }
  };

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <CalendarDays size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Academic Terms</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Manage academic terms and the current scheduling period
            </p>
          </div>
        </div>
        <button
          onClick={() => { setSelectedTerm(null); setIsModalOpen(true); }}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
        >
          <Plus size={16} />
          <span>Create Term</span>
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
          <h3 className="text-[14px] font-bold text-gray-950">Term Registry</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Total Terms: {terms.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading academic terms...
          </div>
        ) : terms.length === 0 && !fetchError ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No academic terms found. Create one to start scheduling.
          </div>
        ) : terms.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Term</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Start Date</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">End Date</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Sessions</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Published</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Status</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {terms.map((term) => (
                  <tr key={term.termId} className="hover:bg-gray-50/60 transition-colors group">
                    <td className="py-3.5 px-4">
                      <span className="text-[#3B96FF] font-bold text-[14px] block">{term.label}</span>
                      <span className="text-[11px] text-gray-400 block font-normal">ID #{term.termId}</span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-medium">{formatDate(term.startDate)}</span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-medium">{formatDate(term.endDate)}</span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {term._count?.schedulingSessions ?? 0}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {term._count?.publishedTimetables ?? 0}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button onClick={() => toggleCurrent(term)}>
                        {term.isCurrent ? (
                          <span className="text-emerald-600 bg-emerald-50 border border-emerald-100 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center justify-center max-w-[75px] mx-auto">
                            Current
                          </span>
                        ) : (
                          <span className="text-gray-400 bg-gray-50 border border-gray-100 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center justify-center max-w-[75px] mx-auto">
                            Inactive
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-1">
                      <button
                        onClick={() => { setSelectedTerm(term); setIsModalOpen(true); }}
                        className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Edit size={15} />
                      </button>
                      <button
                        onClick={() => handleDelete(term.termId)}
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

      <AcademicTermFormModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setSelectedTerm(null); }}
        onSuccess={fetchTerms}
        termToEdit={selectedTerm}
      />
    </div>
  );
}