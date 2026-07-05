"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import FacultyAvailabilityFormModal from "@/components/faculty-availability/FacultyAvailabilityFormModal";
import { CalendarCheck, Plus, Trash2, Edit, AlertCircle } from "lucide-react";

interface FacultyOption {
  facultyId:    number;
  employeeCode: string;
  fullName:     string;
  isActive:     boolean;
}

interface FacultyAvailability {
  facultyId:        number;
  slotId:           number;
  availabilityType: "preferred" | "available" | "unavailable";
  faculty?: {
    facultyId:    number;
    employeeCode: string;
    fullName:     string;
    isActive:     boolean;
    facultyDepartments?: Array<{
      isPrimary:  boolean;
      department: { name: string; code: string };
    }>;
  };
  timeSlot?: {
    slotId:       number;
    dayOfWeek:    string;
    startTime:    string;
    endTime:      string;
    slotLabel:    string;
    durationMins: number;
    isActive:     boolean;
  };
}

const AVAILABILITY_COLORS: Record<string, string> = {
  preferred:   "bg-emerald-50 text-emerald-600 border-emerald-100",
  available:   "bg-blue-50 text-blue-600 border-blue-100",
  unavailable: "bg-red-50 text-red-500 border-red-100",
};

const AVAILABILITY_LABELS: Record<string, string> = {
  preferred:   "Preferred",
  available:   "Available",
  unavailable: "Unavailable",
};

const DAY_COLORS: Record<string, string> = {
  Monday:    "bg-blue-50 text-blue-600 border-blue-100",
  Tuesday:   "bg-purple-50 text-purple-600 border-purple-100",
  Wednesday: "bg-emerald-50 text-emerald-600 border-emerald-100",
  Thursday:  "bg-amber-50 text-amber-600 border-amber-100",
  Friday:    "bg-rose-50 text-rose-600 border-rose-100",
  Saturday:  "bg-gray-50 text-gray-600 border-gray-100",
};

const DAY_ORDER: Record<string, number> = {
  Monday: 0, Tuesday: 1, Wednesday: 2,
  Thursday: 3, Friday: 4, Saturday: 5,
};

export default function FacultyAvailabilityPage() {
  const [facultyList,        setFacultyList]        = useState<FacultyOption[]>([]);
  const [facultyListError,   setFacultyListError]   = useState<string | null>(null);
  const [selectedFacultyId,  setSelectedFacultyId]  = useState<number>(0);
  const [records,            setRecords]            = useState<FacultyAvailability[]>([]);
  const [loading,            setLoading]            = useState(false);
  const [recordsError,       setRecordsError]       = useState<string | null>(null);
  const [isModalOpen,        setIsModalOpen]        = useState(false);
  const [selectedRecord,     setSelectedRecord]     = useState<FacultyAvailability | null>(null);

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const selectedFaculty = facultyList.find((f) => f.facultyId === selectedFacultyId);

  // Fetch faculty list on mount
  useEffect(() => {
    const token = getAuthToken();
    const role  = localStorage.getItem("role") || "ADMIN";

    fetch("/api/faculty", {
      headers: {
        "Content-Type": "application/json",
        Authorization:  `Bearer ${token}`,
        "x-user-role":  role,
      },
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.success) setFacultyList(res.data);
        else setFacultyListError(res.message || "Failed to load faculty.");
      })
      .catch(() => setFacultyListError("Network error while loading faculty."));
  }, []);

  const fetchRecords = useCallback(async () => {
    if (!selectedFacultyId) {
      setRecords([]);
      return;
    }
    setLoading(true);
    setRecordsError(null);
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(
        `/api/faculty-availability?facultyId=${selectedFacultyId}`,
        {
          headers: {
            "Content-Type": "application/json",
            Authorization:  `Bearer ${token}`,
            "x-user-role":  role,
          },
        }
      );

      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        // Sort by calendar day then start time
        const sorted = [...result.data].sort((a: FacultyAvailability, b: FacultyAvailability) => {
          const dayA = a.timeSlot?.dayOfWeek ?? "";
          const dayB = b.timeSlot?.dayOfWeek ?? "";
          const dayDiff = (DAY_ORDER[dayA] ?? 99) - (DAY_ORDER[dayB] ?? 99);
          if (dayDiff !== 0) return dayDiff;
          return (a.timeSlot?.startTime ?? "").localeCompare(b.timeSlot?.startTime ?? "");
        });
        setRecords(sorted);
      } else {
        setRecords([]);
        setRecordsError(result.message || "Failed to load availability records.");
      }
    } catch (err) {
      console.error("Failed to fetch faculty availability", err);
      setRecords([]);
      setRecordsError("Network error while loading availability records.");
    } finally {
      setLoading(false);
    }
  }, [selectedFacultyId]);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  const handleDelete = async (facultyId: number, slotId: number) => {
    if (!confirm("Remove this availability record? This cannot be undone.")) return;
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(
        `/api/faculty-availability?facultyId=${facultyId}&slotId=${slotId}`,
        {
          method:  "DELETE",
          headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
        }
      );

      const result = await res.json();
      if (res.ok && result.success) {
        fetchRecords();
      } else {
        alert(result.message || "Unable to delete this record.");
      }
    } catch {
      alert("Network error while deleting the record.");
    }
  };

  // Stable slot ID list for the modal's dropdown filter
  const existingSlotIds = useMemo(
    () => records.map((r) => r.slotId),
    [records]
  );

  // Primary department for display
  const primaryDept = (record: FacultyAvailability) =>
    record.faculty?.facultyDepartments?.find((fd) => fd.isPrimary)?.department;

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <CalendarCheck size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Faculty Availability</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Manage faculty scheduling preferences per time slot
            </p>
          </div>
        </div>
        <button
          onClick={() => {
            if (!selectedFacultyId) {
              alert("Please select a faculty member first.");
              return;
            }
            setSelectedRecord(null);
            setIsModalOpen(true);
          }}
          disabled={!selectedFacultyId}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2 disabled:bg-blue-300 disabled:cursor-not-allowed"
        >
          <Plus size={16} />
          <span>Add Record</span>
        </button>
      </div>

      {facultyListError && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl text-[12px] font-medium bg-red-50 text-red-600 border border-red-100">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>{facultyListError}</span>
        </div>
      )}

      {/* Faculty Selector */}
      <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <label className="block text-[12px] font-bold text-gray-600 mb-2 uppercase tracking-wider">
          Select Faculty Member *
        </label>
        <select
          value={selectedFacultyId}
          onChange={(e) => setSelectedFacultyId(Number(e.target.value))}
          className="w-full max-w-md px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all"
        >
          <option value={0} disabled>Select a faculty member</option>
          {facultyList.map((f) => (
            <option key={f.facultyId} value={f.facultyId}>
              {f.employeeCode} — {f.fullName}{!f.isActive ? " (Inactive)" : ""}
            </option>
          ))}
        </select>
        {selectedFaculty && (
          <p className="text-[11px] text-gray-400 mt-2">
            {records.length} availability record{records.length !== 1 ? "s" : ""} defined
          </p>
        )}
      </div>

      {/* Records Table */}
      {selectedFacultyId > 0 && (
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-[14px] font-bold text-gray-950">Availability Schedule</h3>
            <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
              Total: {records.length}
            </span>
          </div>

          {recordsError && (
            <div className="flex items-start gap-2.5 p-3.5 mb-4 rounded-xl text-[12px] font-medium bg-red-50 text-red-600 border border-red-100">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{recordsError}</span>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
              Loading availability records...
            </div>
          ) : records.length === 0 && !recordsError ? (
            <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
              No availability records for this faculty member yet.
            </div>
          ) : records.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/70">
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Slot</th>
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Day</th>
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Time</th>
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Availability</th>
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                  {records.map((rec) => (
                    <tr
                      key={`${rec.facultyId}-${rec.slotId}`}
                      className="hover:bg-gray-50/60 transition-colors group"
                    >
                      <td className="py-3.5 px-4">
                        <span className="text-[#3B96FF] font-bold text-[14px] block">
                          {rec.timeSlot?.slotLabel ?? "—"}
                        </span>
                        <span className="text-[11px] text-gray-400 block font-normal">
                          {rec.timeSlot?.durationMins} min
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border inline-block ${DAY_COLORS[rec.timeSlot?.dayOfWeek ?? ""] ?? ""}`}>
                          {rec.timeSlot?.dayOfWeek ?? "—"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className="text-[12px] text-gray-700 font-medium">
                          {rec.timeSlot?.startTime} – {rec.timeSlot?.endTime}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border inline-block ${AVAILABILITY_COLORS[rec.availabilityType] ?? ""}`}>
                          {AVAILABILITY_LABELS[rec.availabilityType] ?? rec.availabilityType}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-1">
                        <button
                          onClick={() => { setSelectedRecord(rec); setIsModalOpen(true); }}
                          className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                        >
                          <Edit size={15} />
                        </button>
                        <button
                          onClick={() => handleDelete(rec.facultyId, rec.slotId)}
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
      )}

      {selectedFacultyId > 0 && (
        <FacultyAvailabilityFormModal
          isOpen={isModalOpen}
          onClose={() => { setIsModalOpen(false); setSelectedRecord(null); }}
          onSuccess={fetchRecords}
          facultyId={selectedFacultyId}
          existingSlotIds={existingSlotIds}
          recordToEdit={selectedRecord}
        />
      )}
    </div>
  );
}