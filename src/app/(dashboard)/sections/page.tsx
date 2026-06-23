"use client";

import React, { useState, useEffect, useCallback } from "react";
import SectionFormModal from "@/components/sections/SectionFormModal";
import { Layers, Plus, Trash2, Edit, Filter } from "lucide-react";

interface Section {
  id: number;
  sectionName: string;
  program: string;
  semester: number;
  strength: number;
  shift: "MORNING" | "EVENING";
  isActive: boolean;
  sectionCourses?: any[];
  timetables?: any[];
}

export default function SectionsPage() {
  const [sections, setSections] = useState<Section[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedSection, setSelectedSection] = useState<Section | null>(null);

  // Advanced Matrix Filters Matrix
  const [programFilter, setProgramFilter] = useState<string>("");
  const [semesterFilter, setSemesterFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const fetchSectionRecords = useCallback(async () => {
    setLoading(true);
    try {
      const token = getAuthToken();
      const role = localStorage.getItem("role") || "ADMIN";

      const queryParams = new URLSearchParams();
      if (statusFilter !== "ALL") queryParams.append("isActive", String(statusFilter === "ACTIVE"));
      if (programFilter.trim() !== "") queryParams.append("program", programFilter.trim().toUpperCase());
      if (semesterFilter.trim() !== "") queryParams.append("semester", semesterFilter.trim());

      const res = await fetch(`/api/sections?${queryParams.toString()}`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
          "x-user-role": role
        }
      });

      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setSections(result.data);
      } else {
        setSections([]);
      }
    } catch (err) {
      console.error("Failed processing database sections query layers", err);
      setSections([]);
    } finally {
      setLoading(false);
    }
  }, [programFilter, semesterFilter, statusFilter]);

  useEffect(() => {
    fetchSectionRecords();
  }, [fetchSectionRecords]);

  const toggleSectionState = async (sec: Section) => {
    try {
      const token = getAuthToken();
      const role = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/sections?id=${sec.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
          "x-user-role": role
        },
        body: JSON.stringify({ isActive: !sec.isActive })
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchSectionRecords();
      } else {
        alert(result.message || "Failed altering target runtime visibility configuration.");
      }
    } catch (err) {
      alert("Error parsing status validation pipeline.");
    }
  };

  const handleDeleteSection = async (id: number) => {
    try {
      const token = getAuthToken();
      const role = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/sections?id=${id}`, {
        method: "DELETE",
        headers: {
          "Authorization": `Bearer ${token}`,
          "x-user-role": role
        }
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchSectionRecords();
      } else {
        alert(result.message || "Deletion restriction triggered by linked data maps.");
      }
    } catch (err) {
      alert("Network exception communicating data removal request operations.");
    }
  };

  return (
    <div className="space-y-8 text-gray-700">
      
      {/* Top Header Grid Section */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <Layers size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Academic Sections Engine</h2>
            <p className="text-[12px] text-gray-400 font-medium">Configure semester streams, target student group sizes, and curriculum allocations</p>
          </div>
        </div>
        <button
          onClick={() => { setSelectedSection(null); setIsModalOpen(true); }}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
        >
          <Plus size={16} />
          <span>Create Section</span>
        </button>
      </div>

      {/* Advanced Structural Filter Control Panel */}
      <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
        <div>
          <label className="block text-[11px] font-bold text-gray-400 mb-1.5 uppercase tracking-wider">Search Program</label>
          <input
            type="text"
            placeholder="e.g., BSCS"
            value={programFilter}
            onChange={(e) => setProgramFilter(e.target.value)}
            className="w-full px-3 py-1.5 border border-gray-200 rounded-xl text-[13px] font-medium text-gray-800 placeholder-gray-300 focus:outline-none focus:border-[#3B96FF]"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-gray-400 mb-1.5 uppercase tracking-wider">Filter Semester</label>
          <input
            type="number"
            placeholder="e.g., 4"
            min={1}
            value={semesterFilter}
            onChange={(e) => setSemesterFilter(e.target.value)}
            className="w-full px-3 py-1.5 border border-gray-200 rounded-xl text-[13px] font-medium text-gray-800 placeholder-gray-300 focus:outline-none focus:border-[#3B96FF]"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-gray-400 mb-1.5 uppercase tracking-wider">Validation State</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 border border-gray-200 rounded-xl text-[13px] font-semibold bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF]"
          >
            <option value="ALL">All Sections</option>
            <option value="ACTIVE">Active Records Only</option>
            <option value="INACTIVE">Deactivated Contexts</option>
          </select>
        </div>
        <button
          onClick={fetchSectionRecords}
          className="w-full border border-gray-200 text-gray-700 bg-gray-50/50 hover:bg-gray-50 text-[13px] font-bold py-2 rounded-xl transition-all flex items-center justify-center gap-2"
        >
          <Filter size={14} />
          <span>Sync Workspace</span>
        </button>
      </div>

      {/* Main Core Dataset Table */}
      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-gray-950">Active Block Streams</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Total Sections Scanned: {sections.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Parsing spatial sequence section arrays...
          </div>
        ) : sections.length === 0 ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No academic stream layers mapped under given parameters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Target Section Identifier</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Structural Context</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Batch Capacity</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">System State</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {sections.map((sec) => (
                  <tr key={sec.id} className="hover:bg-gray-50/60 transition-colors group">
                    <td className="py-3.5 px-4">
                      <span className="text-[#3B96FF] font-bold text-[14px] block">
                        {sec.program}-{sec.semester}{sec.sectionName}
                      </span>
                      <span className="text-[11px] text-gray-400 block font-normal">
                        Internal ID Reference Mapping Node: #{sec.id}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="space-y-1">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-block ${
                          sec.shift === "MORNING" 
                            ? "bg-amber-50 text-amber-600 border border-amber-100" 
                            : "bg-purple-50 text-purple-600 border border-purple-100"
                        }`}>
                          {sec.shift} Stream
                        </span>
                        <span className="text-[11px] text-gray-500 block font-medium">
                          Linked Courses: {sec.sectionCourses?.length || 0} | Timetable Slots: {sec.timetables?.length || 0}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[13px] text-gray-950 font-bold bg-gray-50 border border-gray-100 px-3 py-1 rounded-lg inline-block">
                        {sec.strength} Seats
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button 
                        onClick={() => toggleSectionState(sec)}
                        className="text-gray-400 hover:text-[#3B96FF] transition-colors"
                      >
                        {sec.isActive ? (
                          <span className="text-emerald-600 bg-emerald-50 border border-emerald-100 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center justify-center max-w-[75px] mx-auto text-center">Active</span>
                        ) : (
                          <span className="text-red-500 bg-red-50 border border-red-100 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center justify-center max-w-[75px] mx-auto text-center">Disabled</span>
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
                        onClick={() => { if(confirm("Flag this block section node off?")) handleDeleteSection(sec.id); }}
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

      <SectionFormModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setSelectedSection(null); }}
        onSuccess={fetchSectionRecords}
        sectionToEdit={selectedSection}
      />
    </div>
  );
}