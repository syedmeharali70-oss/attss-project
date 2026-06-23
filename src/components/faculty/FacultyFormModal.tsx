"use client";

import React, { useState, useEffect } from "react";
import { X, Loader2, Plus } from "lucide-react";

interface FacultyFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  facultyToEdit?: any;
}

interface UserDropdownItem {
  id: number;
  name: string;
  email: string;
}

export default function FacultyFormModal({ isOpen, onClose, onSuccess, facultyToEdit }: FacultyFormModalProps) {
  const [formData, setFormData] = useState({
    userId: "",
    employeeId: "",
    facultyType: "PERMANENT",
    specialization: "",
    maxWeeklyHours: 18
  });

  const [availableUsers, setAvailableUsers] = useState<UserDropdownItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 🌟 Fetch users cleanly using the unified route query parameter bypass
  useEffect(() => {
    if (isOpen && !facultyToEdit) {
      const loadUnassignedUsers = async () => {
        try {
          const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
          const token = match ? match[2] : "";
          
          const res = await fetch("/api/faculty?unassigned=true", {
            headers: { 
              "Authorization": `Bearer ${token}`,
              "x-user-role": localStorage.getItem("role") || "ADMIN"
            }
          });
          
          if (res.ok) {
            const result = await res.json();
            if (result.success && Array.isArray(result.data)) {
              setAvailableUsers(result.data);
              return;
            }
          }
          setAvailableUsers([]);
        } catch (err) {
          console.error("Failed downloading data layer sequences", err);
          setAvailableUsers([]);
        }
      };
      loadUnassignedUsers();
    }
  }, [isOpen, facultyToEdit]);

  // Handle baseline settings transformations without producing raw null mutations
  useEffect(() => {
    if (facultyToEdit) {
      setFormData({
        userId: String(facultyToEdit.userId || ""),
        employeeId: facultyToEdit.employeeId || "",
        facultyType: facultyToEdit.facultyType || "PERMANENT",
        specialization: facultyToEdit.specialization || "", // Safe structural string conversion rule
        maxWeeklyHours: facultyToEdit.maxWeeklyHours || 18
      });
    } else {
      setFormData({
        userId: "",
        employeeId: "",
        facultyType: "PERMANENT",
        specialization: "",
        maxWeeklyHours: 18
      });
    }
  }, [facultyToEdit, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const url = facultyToEdit ? `/api/faculty?id=${facultyToEdit.id}` : "/api/faculty";
    const method = facultyToEdit ? "PUT" : "POST";

    try {
      const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
      const token = match ? match[2] : "";
      const role = localStorage.getItem("role") || "ADMIN";

      const payload: any = {
        employeeId: formData.employeeId.trim().toUpperCase(),
        facultyType: formData.facultyType,
        specialization: formData.specialization.trim() || null,
        maxWeeklyHours: Number(formData.maxWeeklyHours)
      };

      if (!facultyToEdit) {
        payload.userId = Number(formData.userId);
      }

      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
          "x-user-role": role
        },
        body: JSON.stringify(payload)
      });

      const resData = await response.json();
      if (!response.ok || !resData.success) {
        throw new Error(resData.message || "Pipeline parameters optimization execution failed.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "System mutation execution tracking engine error.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">
        
        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <h3 className="text-[14px] font-bold text-gray-950">
            {facultyToEdit ? "Adjust Profile Allocation Rules" : "Configure Core Faculty Mapping"}
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 bg-red-50 border border-red-100 text-red-600 text-[12px] font-medium rounded-xl">
              {error}
            </div>
          )}

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Target Profile Account Link *</label>
            {facultyToEdit ? (
              <input
                type="text"
                disabled
                value={`Locked Database Reference Link ID: ${formData.userId}`}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-100 text-[13px] font-medium bg-gray-50 text-gray-400 cursor-not-allowed"
              />
            ) : (
              <select
                required
                value={formData.userId || ""}
                onChange={(e) => setFormData({ ...formData, userId: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-800 focus:outline-none focus:border-[#3B96FF]"
              >
                <option value="">-- Connect Unassigned Faculty Link Map --</option>
                {availableUsers.map(u => (
                  <option key={u.id} value={u.id}>{u.name || "Unnamed Base Profile"} — {u.email}</option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Employee Reference ID *</label>
              <input
                type="text"
                required
                placeholder="e.g., EMP-401"
                value={formData.employeeId || ""}
                onChange={(e) => setFormData({ ...formData, employeeId: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Classification Rank</label>
              <select
                value={formData.facultyType || "PERMANENT"}
                onChange={(e) => setFormData({ ...formData, facultyType: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-semibold bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF]"
              >
                <option value="PERMANENT">PERMANENT Staff</option>
                <option value="VISITING">VISITING Professor</option>
                <option value="ADJUNCT">ADJUNCT Framework</option> 
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Max Weekly Threshold Limit (Hours) *</label>
            <input
              type="number"
              required
              min={1}
              max={168}
              value={formData.maxWeeklyHours || 18}
              onChange={(e) => setFormData({ ...formData, maxWeeklyHours: Number(e.target.value) })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Technical Domain Specialization</label>
            <input
              type="text"
              placeholder="e.g., Distributed Framework Architectures"
              value={formData.specialization || ""}
              onChange={(e) => setFormData({ ...formData, specialization: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-50 bg-white">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-gray-200 text-gray-600 rounded-xl text-[13px] font-bold hover:bg-gray-50 transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] shadow-[0_4px_12px_rgba(59,150,255,0.15)] transition-all flex items-center gap-2"
            >
              {loading ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>{facultyToEdit ? "Update Matrix Parameters" : "Map Space Node"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}