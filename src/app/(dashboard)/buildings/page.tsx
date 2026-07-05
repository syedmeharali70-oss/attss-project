"use client";

import React, { useState, useEffect, useCallback } from "react";
import BuildingFormModal from "@/components/buildings/BuildingFormModal";
import { Landmark, Plus, Trash2, Edit, AlertCircle } from "lucide-react";

interface Building {
  buildingId: number;
  name:       string;
  code:       string;
  _count?: {
    rooms: number;
  };
}

export default function BuildingsPage() {
  const [buildings,        setBuildings]        = useState<Building[]>([]);
  const [loading,          setLoading]          = useState(true);
  const [fetchError,       setFetchError]       = useState<string | null>(null);
  const [isModalOpen,      setIsModalOpen]      = useState(false);
  const [selectedBuilding, setSelectedBuilding] = useState<Building | null>(null);

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const fetchBuildings = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch("/api/buildings", {
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
      });

      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setBuildings(result.data);
      } else {
        setBuildings([]);
        setFetchError(result.message || "Failed to load buildings.");
      }
    } catch (err) {
      console.error("Failed to fetch buildings", err);
      setBuildings([]);
      setFetchError("Network error while loading buildings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBuildings();
  }, [fetchBuildings]);

  const handleDelete = async (buildingId: number) => {
    if (!confirm("Delete this building? This cannot be undone.")) return;
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/buildings?id=${buildingId}`, {
        method:  "DELETE",
        headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchBuildings();
      } else {
        alert(result.message || "Unable to delete this building.");
      }
    } catch {
      alert("Network error while deleting the building.");
    }
  };

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <Landmark size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Buildings</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Manage physical buildings and campus structure
            </p>
          </div>
        </div>
        <button
          onClick={() => { setSelectedBuilding(null); setIsModalOpen(true); }}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
        >
          <Plus size={16} />
          <span>Create Building</span>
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
          <h3 className="text-[14px] font-bold text-gray-950">Building Registry</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Total Buildings: {buildings.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading buildings...
          </div>
        ) : buildings.length === 0 && !fetchError ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No buildings found. Create one to get started.
          </div>
        ) : buildings.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Building</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Rooms</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {buildings.map((b) => (
                  <tr key={b.buildingId} className="hover:bg-gray-50/60 transition-colors group">
                    <td className="py-3.5 px-4">
                      <span className="text-[#3B96FF] font-bold block">{b.code}</span>
                      <span className="text-[11px] text-gray-400 block font-normal">{b.name}</span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {b._count?.rooms ?? 0}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-1">
                      <button
                        onClick={() => { setSelectedBuilding(b); setIsModalOpen(true); }}
                        className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Edit size={15} />
                      </button>
                      <button
                        onClick={() => handleDelete(b.buildingId)}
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

      <BuildingFormModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setSelectedBuilding(null); }}
        onSuccess={fetchBuildings}
        buildingToEdit={selectedBuilding}
      />
    </div>
  );
}