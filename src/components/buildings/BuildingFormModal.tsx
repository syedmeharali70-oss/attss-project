"use client";

import React, { useState, useEffect } from "react";
import { X, Loader2, Plus } from "lucide-react";

interface BuildingFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  buildingToEdit?: any;
}

export default function BuildingFormModal({ isOpen, onClose, onSuccess, buildingToEdit }: BuildingFormModalProps) {
  const [formData, setFormData] = useState({
    buildingName: "",
    buildingCode: "",
    location: ""
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (buildingToEdit) {
      setFormData({
        buildingName: buildingToEdit.buildingName,
        buildingCode: buildingToEdit.buildingCode,
        location: buildingToEdit.location || ""
      });
    } else {
      setFormData({ buildingName: "", buildingCode: "", location: "" });
    }
  }, [buildingToEdit, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const url = buildingToEdit ? `/api/buildings?id=${buildingToEdit.id}` : "/api/buildings";
    const method = buildingToEdit ? "PUT" : "POST";

    const getAuthToken = () => {
      if (typeof window === "undefined") return "";
      const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
      return match ? match[2] : "";
    };

    try {
      const token = getAuthToken();
      const role = typeof window !== "undefined" ? localStorage.getItem("role") || "ADMIN" : "ADMIN";

      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
          "x-user-role": role
        },
        body: JSON.stringify(formData)
      });

      const resData = await response.json();
      if (!response.ok || !resData.success) {
        throw new Error(resData.message || "Failed processing transaction.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "An expected error caught within middleware validation engine.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-md w-full overflow-hidden border border-gray-100 text-gray-700 animation-layer">
        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center">
          <h3 className="text-[14px] font-bold text-gray-950">
            {buildingToEdit ? "Update Structural Parameters Blueprint" : "Register Core Structural Boundary"}
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && <div className="p-3 bg-red-50 border border-red-100 text-red-600 text-[12px] font-medium rounded-xl">{error}</div>}

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Building Structure Name *</label>
            <input
              type="text"
              required
              placeholder="e.g., Jinnah Block, Science Complex"
              value={formData.buildingName}
              onChange={(e) => setFormData({ ...formData, buildingName: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] text-gray-800"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Global Identity Code *</label>
            <input
              type="text"
              required
              placeholder="e.g., JB, SC"
              value={formData.buildingCode}
              onChange={(e) => setFormData({ ...formData, buildingCode: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] text-gray-800 font-mono text-upper"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Geographical Description / Location</label>
            <input
              type="text"
              placeholder="e.g., Sector Sector-IV North Side Campus"
              value={formData.location}
              onChange={(e) => setFormData({ ...formData, location: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] text-gray-800"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-50">
            <button type="button" onClick={onClose} className="px-4 py-2 border border-gray-200 text-gray-600 rounded-xl text-[13px] font-bold hover:bg-gray-50">
              Cancel
            </button>
            <button type="submit" disabled={loading} className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] flex items-center gap-2">
              {loading ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>{buildingToEdit ? "Synchronize Configuration" : "Deploy Structure Node"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}