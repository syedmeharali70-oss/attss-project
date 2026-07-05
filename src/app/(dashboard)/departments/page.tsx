"use client";

import React, { useState, useEffect, useCallback } from "react";
import DepartmentFormModal from "@/components/departments/DepartmentFormModal";
import { Landmark, Plus, Trash2, Edit } from "lucide-react";

interface Department {
  departmentId: number;
  name: string;
  code: string;
  _count?: {
    programs: number;
    courses: number;
    facultyDepartments: number;
  };
}

export default function DepartmentsPage() {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedDepartment, setSelectedDepartment] = useState<Department | null>(null);

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const fetchDepartmentRecords = useCallback(async () => {
    setLoading(true);
    try {
      const token = getAuthToken();
      const role = localStorage.getItem("role") || "ADMIN";

      const res = await fetch("/api/departments", {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
          "x-user-role": role,
        },
      });

      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setDepartments(result.data);
      } else {
        setDepartments([]);
      }
    } catch (err) {
      console.error("Failed to fetch department records", err);
      setDepartments([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDepartmentRecords();
  }, [fetchDepartmentRecords]);

  const handleDeleteDepartment = async (departmentId: number) => {
    if (!confirm("Delete this department? This cannot be undone.")) return;
    try {
      const token = getAuthToken();
      const role = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/departments?id=${departmentId}`, {
        method: "DELETE",
        headers: {
          "Authorization": `Bearer ${token}`,
          "x-user-role": role,
        },
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchDepartmentRecords();
      } else {
        alert(result.message || "Unable to delete this department.");
      }
    } catch (err) {
      alert("Network error while deleting the department.");
    }
  };

  return (
    <div className="space-y-8 text-gray-700">

      {/* Top Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <Landmark size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Departments</h2>
            <p className="text-[12px] text-gray-400 font-medium">Manage academic departments and their codes</p>
          </div>
        </div>
        <button
          onClick={() => { setSelectedDepartment(null); setIsModalOpen(true); }}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
        >
          <Plus size={16} />
          <span>Create Department</span>
        </button>
      </div>

      {/* Main Table */}
      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-gray-950">Department Registry</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Total Departments: {departments.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading departments...
          </div>
        ) : departments.length === 0 ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No departments found. Create one to get started.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Department</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Programs</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Courses</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Faculty</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {departments.map((dept) => (
                  <tr key={dept.departmentId} className="hover:bg-gray-50/60 transition-colors group">
                    <td className="py-3.5 px-4">
                      <span className="text-[#3B96FF] font-bold text-[14px] block">{dept.code}</span>
                      <span className="text-[11px] text-gray-400 block font-normal">{dept.name}</span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {dept._count?.programs ?? 0}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {dept._count?.courses ?? 0}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {dept._count?.facultyDepartments ?? 0}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-1">
                      <button
                        onClick={() => { setSelectedDepartment(dept); setIsModalOpen(true); }}
                        className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Edit size={15} />
                      </button>
                      <button
                        onClick={() => handleDeleteDepartment(dept.departmentId)}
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

      <DepartmentFormModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setSelectedDepartment(null); }}
        onSuccess={fetchDepartmentRecords}
        departmentToEdit={selectedDepartment}
      />
    </div>
  );
}