"use client";

/**
 * src/app/(dashboard)/faculty-workload/page.tsx
 *
 * Faculty Workload Policy management page.
 *
 * Lets admins view and edit contract dates, weekly-hour overrides, and
 * course-load caps per faculty member — the admin surface that was
 * previously entirely missing (contract data could only be set via the
 * seed script or direct database access). Computes and displays contract
 * status (Active / Expiring Soon / Expired) using the same logic the API
 * applies server-side, so filtering and display are always consistent.
 *
 * Uses apiFetch (HttpOnly cookie auth) — the project's established
 * standard since the Phase 2 auth migration.
 */

import React, { useState, useEffect, useCallback, useMemo } from "react";
import FacultyWorkloadPolicyFormModal, { type FacultyWorkloadRow } from "@/components/faculty-workload/FacultyWorkloadPolicyFormModal";
import BulkRenewalModal from "@/components/faculty-workload/BulkRenewalModal";
import KpiCard from "@/components/analytics/KpiCard";
import {
  Briefcase, Search, AlertCircle, CheckCircle2, Clock, XCircle,
  Edit, RefreshCw,
} from "lucide-react";
import { apiFetch } from "@/lib/apiFetch";

const FACULTY_TYPE_LABELS: Record<string, string> = {
  permanent:   "Permanent",
  visiting:    "Visiting",
  contractual: "Contractual",
};

const STATUS_STYLES: Record<string, string> = {
  active:        "bg-emerald-50 text-emerald-600 border-emerald-100",
  expiring_soon: "bg-amber-50 text-amber-600 border-amber-100",
  expired:       "bg-red-50 text-red-500 border-red-100",
};

const STATUS_LABELS: Record<string, string> = {
  active:        "Active",
  expiring_soon: "Expiring Soon",
  expired:       "Expired",
};

type FacultyWorkloadRowWithStatus = FacultyWorkloadRow & { contractStatus: string };

export default function FacultyWorkloadPage() {
  const [faculty,    setFaculty]    = useState<FacultyWorkloadRowWithStatus[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Filters
  const [search,           setSearch]           = useState("");
  const [facultyTypeFilter, setFacultyTypeFilter] = useState("");
  const [statusFilter,     setStatusFilter]     = useState("");

  // Single-edit modal
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedRow,     setSelectedRow]     = useState<FacultyWorkloadRow | null>(null);

  // Bulk renewal
  const [selectedIds,       setSelectedIds]       = useState<Set<number>>(new Set());
  const [isBulkModalOpen,   setIsBulkModalOpen]   = useState(false);

  // Toast, matching the pattern established on sections_page.tsx
  const [toast, setToast] = useState<{ type: "success" | "error"; message: string } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const fetchFaculty = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res    = await apiFetch("/api/faculty-workload-policy");
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setFaculty(result.data);
      } else {
        setFaculty([]);
        setFetchError(result.message || "Failed to load faculty workload data.");
      }
    } catch (err) {
      console.error("Failed to fetch faculty workload policies", err);
      setFaculty([]);
      setFetchError("Network error while loading faculty workload data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFaculty();
  }, [fetchFaculty]);

  // ── Summary counts ──────────────────────────────────────────────────────────
  const activeCount       = faculty.filter((f) => f.contractStatus === "active").length;
  const expiringSoonCount = faculty.filter((f) => f.contractStatus === "expiring_soon").length;
  const expiredCount      = faculty.filter((f) => f.contractStatus === "expired").length;

  // ── Filtering ────────────────────────────────────────────────────────────────
  const filteredFaculty = useMemo(() => {
    const term = search.trim().toLowerCase();
    return faculty.filter((f) => {
      if (facultyTypeFilter && f.facultyType !== facultyTypeFilter) return false;
      if (statusFilter && f.contractStatus !== statusFilter) return false;
      if (term && !f.fullName.toLowerCase().includes(term) && !f.employeeCode.toLowerCase().includes(term)) {
        return false;
      }
      return true;
    });
  }, [faculty, search, facultyTypeFilter, statusFilter]);


  const toggleSelected = (facultyId: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(facultyId)) next.delete(facultyId);
      else next.add(facultyId);
      return next;
    });
  };

  const selectedFacultySummaries = faculty
    .filter((f) => selectedIds.has(f.facultyId))
    .map((f) => ({ facultyId: f.facultyId, fullName: f.fullName }));

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <Briefcase size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Faculty Workload Policy</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Manage contract dates, weekly-hour overrides, and course-load caps
            </p>
          </div>
        </div>
        {selectedIds.size > 0 && (
          <button
            onClick={() => setIsBulkModalOpen(true)}
            className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
          >
            <RefreshCw size={16} />
            <span>Renew {selectedIds.size} Selected</span>
          </button>
        )}
      </div>

      {/* Toast */}
      {toast && (
        <div
          className={`flex items-start gap-2.5 p-3.5 rounded-xl text-[12px] font-medium border ${
            toast.type === "success"
              ? "bg-emerald-50 text-emerald-600 border-emerald-100"
              : "bg-red-50 text-red-600 border-red-100"
          }`}
        >
          {toast.type === "success"
            ? <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
            : <AlertCircle size={16} className="shrink-0 mt-0.5" />}
          <span>{toast.message}</span>
        </div>
      )}

      {fetchError && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl text-[12px] font-medium bg-red-50 text-red-600 border border-red-100">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>{fetchError}</span>
        </div>
      )}

      {/* Summary cards */}
      {!loading && !fetchError && faculty.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <KpiCard
            label="Active Faculty"
            value={activeCount}
            icon={CheckCircle2}
            iconBg="bg-emerald-50"
            iconColor="text-emerald-600"
          />
          <KpiCard
            label="Expiring Within 30 Days"
            value={expiringSoonCount}
            icon={Clock}
            iconBg="bg-amber-50"
            iconColor="text-amber-600"
          />
          <KpiCard
            label="Expired Contracts"
            value={expiredCount}
            icon={XCircle}
            iconBg="bg-red-50"
            iconColor="text-red-500"
          />
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search name or employee code…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-2 text-[13px] border border-gray-200 rounded-xl bg-white text-gray-700 placeholder-gray-300 focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30 focus:border-[#3B96FF]"
            />
          </div>

          <select
            value={facultyTypeFilter}
            onChange={(e) => setFacultyTypeFilter(e.target.value)}
            className="w-full px-3 py-2 text-[13px] border border-gray-200 rounded-xl bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30 focus:border-[#3B96FF]"
          >
            <option value="">All Faculty Types</option>
            <option value="permanent">Permanent</option>
            <option value="visiting">Visiting</option>
            <option value="contractual">Contractual</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 text-[13px] border border-gray-200 rounded-xl bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30 focus:border-[#3B96FF]"
          >
            <option value="">All Contract Statuses</option>
            <option value="active">Active</option>
            <option value="expiring_soon">Expiring Soon</option>
            <option value="expired">Expired</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-gray-950">Faculty Registry</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Showing: {filteredFaculty.length} of {faculty.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading faculty workload data...
          </div>
        ) : filteredFaculty.length === 0 && !fetchError ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No faculty match the current filters.
          </div>
        ) : filteredFaculty.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 w-8"></th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Faculty</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Type</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Max Weekly Hrs</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Contract</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Status</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {filteredFaculty.map((f) => (
                  <tr key={f.facultyId} className="hover:bg-gray-50/60 transition-colors group">
                    <td className="py-3.5 px-4">
                      {f.facultyType !== "permanent" && (
                        <input
                          type="checkbox"
                          checked={selectedIds.has(f.facultyId)}
                          onChange={() => toggleSelected(f.facultyId)}
                          className="w-4 h-4 accent-[#3B96FF]"
                        />
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="text-gray-950 font-bold text-[14px] block">{f.fullName}</span>
                      <span className="text-[11px] text-gray-400 block font-normal">{f.employeeCode}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-gray-50 border border-gray-100 text-gray-600 inline-block">
                        {FACULTY_TYPE_LABELS[f.facultyType] ?? f.facultyType}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {f.effectiveMaxWeeklyHours}h
                      </span>
                      {f.effectiveMaxWeeklyHours !== f.baseMaxWeeklyHours && (
                        <span className="text-[10px] text-gray-400 block mt-0.5">override (base {f.baseMaxWeeklyHours}h)</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {f.contractEnd ? (
                        <span className="text-[12px] text-gray-600 font-medium">
                          {f.contractStart ? `${f.contractStart.slice(0, 10)} → ` : ""}{f.contractEnd.slice(0, 10)}
                        </span>
                      ) : (
                        <span className="text-[11px] text-gray-400 italic">No contract dates</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border inline-block ${STATUS_STYLES[f.contractStatus] ?? ""}`}>
                        {STATUS_LABELS[f.contractStatus] ?? f.contractStatus}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => { setSelectedRow(f); setIsEditModalOpen(true); }}
                        className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Edit size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      <FacultyWorkloadPolicyFormModal
        isOpen={isEditModalOpen}
        onClose={() => { setIsEditModalOpen(false); setSelectedRow(null); }}
        onSuccess={() => {
          setToast({ type: "success", message: "Workload policy updated successfully." });
          fetchFaculty();
        }}
        facultyToEdit={selectedRow}
      />

      <BulkRenewalModal
        isOpen={isBulkModalOpen}
        onClose={() => setIsBulkModalOpen(false)}
        selectedFaculty={selectedFacultySummaries}
        onSuccess={(renewedCount) => {
          setToast({
            type:    "success",
            message: `Renewed ${renewedCount} contract${renewedCount !== 1 ? "s" : ""} successfully.`,
          });
          setSelectedIds(new Set());
          fetchFaculty();
        }}
      />
    </div>
  );
}