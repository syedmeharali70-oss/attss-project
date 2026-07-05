"use client";

import React, { useState, useEffect, useCallback } from "react";
import TimeSlotFormModal from "@/components/time-slots/TimeSlotFormModal";
import { Clock, Plus, Trash2, Edit, AlertCircle } from "lucide-react";

interface TimeSlot {
  slotId:       number;
  dayOfWeek:    "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday";  // ← matches modal
  startTime:    string;
  endTime:      string;
  slotLabel:    string;
  durationMins: number;
  isActive:     boolean;
  _count?: {
    facultyAvailability: number;
    timetableEntries:    number;
  };
}

// Calendar order for sorting — Prisma enum sort is alphabetical, not calendar.
const DAY_ORDER: Record<string, number> = {
  Monday: 0, Tuesday: 1, Wednesday: 2,
  Thursday: 3, Friday: 4, Saturday: 5,
};

const DAY_COLORS: Record<string, string> = {
  Monday:    "bg-blue-50 text-blue-600 border-blue-100",
  Tuesday:   "bg-purple-50 text-purple-600 border-purple-100",
  Wednesday: "bg-emerald-50 text-emerald-600 border-emerald-100",
  Thursday:  "bg-amber-50 text-amber-600 border-amber-100",
  Friday:    "bg-rose-50 text-rose-600 border-rose-100",
  Saturday:  "bg-gray-50 text-gray-600 border-gray-100",
};

export default function TimeSlotsPage() {
  const [slots,        setSlots]        = useState<TimeSlot[]>([]);
  const [loading,      setLoading]      = useState(true);
  const [fetchError,   setFetchError]   = useState<string | null>(null);
  const [isModalOpen,  setIsModalOpen]  = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null);

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const fetchSlots = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch("/api/time-slots", {
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
      });

      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        // Sort into calendar day order since Prisma enum sort is alphabetical
        const sorted = [...result.data].sort((a: TimeSlot, b: TimeSlot) => {
          const dayDiff = (DAY_ORDER[a.dayOfWeek] ?? 99) - (DAY_ORDER[b.dayOfWeek] ?? 99);
          if (dayDiff !== 0) return dayDiff;
          return a.startTime.localeCompare(b.startTime);
        });
        setSlots(sorted);
      } else {
        setSlots([]);
        setFetchError(result.message || "Failed to load time slots.");
      }
    } catch (err) {
      console.error("Failed to fetch time slots", err);
      setSlots([]);
      setFetchError("Network error while loading time slots.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSlots();
  }, [fetchSlots]);

  const toggleActive = async (slot: TimeSlot) => {
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/time-slots?id=${slot.slotId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
        body: JSON.stringify({ isActive: !slot.isActive }),
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchSlots();
      } else {
        alert(result.message || "Failed to update slot status.");
      }
    } catch {
      alert("Network error while updating slot status.");
    }
  };

  const handleDelete = async (slotId: number) => {
    if (!confirm("Delete this time slot? This cannot be undone.")) return;
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/time-slots?id=${slotId}`, {
        method:  "DELETE",
        headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchSlots();
      } else {
        alert(result.message || "Unable to delete this time slot.");
      }
    } catch {
      alert("Network error while deleting the time slot.");
    }
  };

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <Clock size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Time Slots</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Define the weekly scheduling grid for timetable generation
            </p>
          </div>
        </div>
        <button
          onClick={() => { setSelectedSlot(null); setIsModalOpen(true); }}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
        >
          <Plus size={16} />
          <span>Create Slot</span>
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
          <h3 className="text-[14px] font-bold text-gray-950">Slot Registry</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Total Slots: {slots.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading time slots...
          </div>
        ) : slots.length === 0 && !fetchError ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No time slots defined. Create slots to build the weekly scheduling grid.
          </div>
        ) : slots.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Slot</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Day</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Time</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Duration</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Usage</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Status</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {slots.map((slot) => (
                  <tr key={slot.slotId} className="hover:bg-gray-50/60 transition-colors group">
                    <td className="py-3.5 px-4">
                      <span className="text-[#3B96FF] font-bold text-[14px] block">{slot.slotLabel}</span>
                      <span className="text-[11px] text-gray-400 block font-normal">ID #{slot.slotId}</span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border inline-block ${DAY_COLORS[slot.dayOfWeek] ?? ""}`}>
                        {slot.dayOfWeek}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-medium">
                        {slot.startTime} – {slot.endTime}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {slot.durationMins} min
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[11px] text-gray-500 font-medium block">
                        {slot._count?.facultyAvailability ?? 0} avail.
                      </span>
                      <span className="text-[11px] text-gray-500 font-medium block">
                        {slot._count?.timetableEntries ?? 0} entries
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button onClick={() => toggleActive(slot)}>
                        {slot.isActive ? (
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
                        onClick={() => { setSelectedSlot(slot); setIsModalOpen(true); }}
                        className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Edit size={15} />
                      </button>
                      <button
                        onClick={() => handleDelete(slot.slotId)}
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

      <TimeSlotFormModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setSelectedSlot(null); }}
        onSuccess={fetchSlots}
        slotToEdit={selectedSlot}
      />
    </div>
  );
}