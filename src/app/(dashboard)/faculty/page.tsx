"use client";

import React, { useState, useEffect, useCallback } from "react";
import FacultyFormModal from "@/components/faculty/FacultyFormModal";
import { Users, Plus, Trash2, Edit } from "lucide-react";

interface UserRelation {
  id: number;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
}

interface Faculty {
  id: number;
  userId: number;
  employeeId: string;
  facultyType: "PERMANENT" | "VISITING" | "CONTRACTUAL";
  specialization?: string | null;
  maxWeeklyHours: number;
  currentWeeklyHours: number | string;
  isActive: boolean;
  user?: UserRelation;
  facultyCourses?: any[];
  wishlists?: any[];
}

export default function FacultyPage() {
  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedFaculty, setSelectedFaculty] = useState<Faculty | null>(null);
  const [typeFilter, setTypeFilter] = useState<string>("ALL");

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const fetchFacultyRecords = useCallback(async () => {
    setLoading(true);
    try {
      const token = getAuthToken();
      const role = localStorage.getItem("role") || "ADMIN";

      let url = "/api/faculty";
      if (typeFilter !== "ALL") {
        url += `?facultyType=${typeFilter}`;
      }

      const res = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
          "x-user-role": role
        }
      });

      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setFaculty(result.data);
      } else {
        setFaculty([]);
      }
    } catch (err) {
      console.error("Failed processing core mapping fetch requests", err);
      setFaculty([]);
    } bits: {
      setLoading(false);
    }
  }, [typeFilter]);

  useEffect(() => {
    fetchFacultyRecords();
  }, [fetchFacultyRecords]);

  const toggleAvailability = async (member: Faculty) => {
    try {
      const token = getAuthToken();
      const role = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/faculty?id=${member.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
          "x-user-role": role
        },
        body: JSON.stringify({ isActive: !member.isActive })
      });

      const result = await res.json();
      if (res.ok) {
        fetchFacultyRecords();
      } else {
        alert(result.message || "Failed altering entity node visibility states.");
      }
    } catch (err) {
      alert("Error parsing status toggling pipeline request.");
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to flag this record as inactive?")) return;
    try {
      const token = getAuthToken();
      const role = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/faculty?id=${id}`, {
        method: "DELETE",
        headers: {
          "Authorization": `Bearer ${token}`,
          "x-user-role": role
        }
      });

      if (res.ok) {
        fetchFacultyRecords();
      } else {
        const result = await res.json();
        alert(result.message || "Pipeline restricted processing deletion command.");
      }
    } catch (err) {
      alert("Error submitting removal logic request layers.");
    }
  };

  return (
    <div className="space-y-8 text-gray-700">
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <Users size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Faculty Resource Registry</h2>
            <p className="text-[12px] text-gray-400 font-medium">Manage structural allocation constraints, tracking weekly hours nodes and type profiles</p>
          </div>
        </div>
        <button
          onClick={() => { setSelectedFaculty(null); setIsModalOpen(true); }}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
        >
          <Plus size={16} />
          <span>Register Faculty</span>
        </button>
      </div>

      <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] flex flex-col md:flex-row gap-5 items-center">
        <div className="w-full md:w-56">
          <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Classification Filter</label>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="w-full px-3 py-2 border border-gray-200 rounded-xl text-[13px] font-semibold bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF]"
          >
            <option value="ALL">All Classifications</option>
            <option value="PERMANENT">Permanent Staff</option>
            <option value="VISITING">Visiting Faculty</option>
            <option value="CONTRACTUAL">Contractual / Adjunct</option>
          </select>
        </div>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-gray-950">Active Roster Logs</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Total Records: {faculty.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading faculty dataset layer...
          </div>
        ) : faculty.length === 0 ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No faculty members mapped in database.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Employee Info</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Load Threshold Matrix</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Specialization Vector</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Status</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {faculty.map((member) => (
                  <tr key={member.id} className="hover:bg-gray-50/60 transition-colors group">
                    <td className="py-3.5 px-4">
                      <span className="text-[#3B96FF] font-bold block">{member.employeeId || "N/A"}</span>
                      <span className="text-[11px] text-gray-400 block font-normal">
                        {member.user?.name || "Identity Unassigned"} ({member.user?.email || "No Email Defined"})
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="space-y-1">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-block ${
                          member.facultyType === "PERMANENT" 
                            ? "bg-emerald-50 text-emerald-600 border border-emerald-100" 
                            : "bg-cyan-50 text-cyan-600 border border-cyan-100"
                        }`}>
                          {member.facultyType}
                        </span>
                        <span className="text-[11px] text-gray-500 block font-medium">
                          Hours Mapped: {Number(member.currentWeeklyHours) || 0} / <span className="font-bold text-gray-950">{member.maxWeeklyHours} Hrs</span>
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[11px] text-gray-600 font-medium block max-w-[180px] truncate mx-auto" title={member.specialization || "General"}>
                        {member.specialization || "General Core Curriculum"}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button 
                        onClick={() => toggleAvailability(member)}
                        className="text-gray-400 hover:text-[#3B96FF] transition-colors"
                      >
                        {member.isActive ? (
                          <span className="text-emerald-600 bg-emerald-50 border border-emerald-100 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center justify-center max-w-[75px] mx-auto text-center">Active</span>
                        ) : (
                          <span className="text-red-500 bg-red-50 border border-red-100 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center justify-center max-w-[75px] mx-auto text-center">Disabled</span>
                        )}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-1">
                      <button
                        onClick={() => { setSelectedFaculty(member); setIsModalOpen(true); }}
                        className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Edit size={15} />
                      </button>
                      <button
                        onClick={() => handleDelete(member.id)}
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

      <FacultyFormModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setSelectedFaculty(null); }}
        onSuccess={fetchFacultyRecords}
        facultyToEdit={selectedFaculty}
      />
    </div>
  );
}