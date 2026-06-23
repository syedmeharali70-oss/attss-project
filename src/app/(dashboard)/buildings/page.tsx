"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import BuildingFormModal from "@/components/buildings/BuildingFormModal";
import { Landmark, Plus, Trash2, Edit, ArrowRight } from "lucide-react";

interface Building {
  id: number;
  buildingName: string;
  buildingCode: string;
  location?: string;
  isActive: boolean;
  _count?: { rooms: number };
}

export default function BuildingsPage() {
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedBuilding, setSelectedBuilding] = useState<Building | null>(null);
  const router = useRouter();

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const fetchBuildings = useCallback(async () => {
    setLoading(true);
    try {
      const token = getAuthToken();
      const role = typeof window !== "undefined" ? localStorage.getItem("role") || "ADMIN" : "ADMIN";

      const res = await fetch("/api/buildings", {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
          "x-user-role": role
        }
      });
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setBuildings(result.data);
      }
    } catch (err) {
      console.error("Error connecting structural systems layout grids.", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBuildings();
  }, [fetchBuildings]);

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to completely erase this block? This triggers relational room cascades!")) return;
    try {
      const token = getAuthToken();
      const role = typeof window !== "undefined" ? localStorage.getItem("role") || "ADMIN" : "ADMIN";

      const res = await fetch(`/api/buildings?id=${id}`, {
        method: "DELETE",
        headers: {
          "Authorization": `Bearer ${token}`,
          "x-user-role": role
        }
      });
      const result = await res.json();
      if (res.ok) {
        fetchBuildings();
      } else {
        alert(result.message || "Operation blocked due to database dependencies.");
      }
    } catch (err) {
      alert("Error cascading drop parameters blueprints.");
    }
  };

  return (
    <div className="space-y-8 text-gray-700">
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <Landmark size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Campus Structural Blocks</h2>
            <p className="text-[12px] text-gray-400 font-medium font-sans">Manage geographical layout constraints and track infrastructural assets parameters</p>
          </div>
        </div>
        <button
          onClick={() => { setSelectedBuilding(null); setIsModalOpen(true); }}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
        >
          <Plus size={16} />
          <span>Register New Building</span>
        </button>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading architectural layout boundaries matrix grids...
          </div>
        ) : buildings.length === 0 ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No spatial infrastructure buildings configured yet. Create a mapping layout above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Identifications Mapping</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Geographical Location Context</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Infrastructural Load</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {buildings.map((b) => (
                  <tr key={b.id} className="hover:bg-gray-50/60 transition-colors group">
                    <td className="py-4 px-4">
                      <span className="text-[#3B96FF] font-bold block">{b.buildingName}</span>
                      <span className="text-[11px] text-gray-400 block font-mono">{b.buildingCode}</span>
                    </td>
                    <td className="py-4 px-4 font-medium text-gray-500">
                      {b.location || "No geographical tags declared"}
                    </td>
                    <td className="py-4 px-4 text-center">
                      <button
                        onClick={() => router.push(`/rooms?buildingId=${b.id}`)}
                        className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-3 py-1 rounded-full hover:bg-[#3B96FF] hover:text-white transition-all inline-flex items-center gap-1.5"
                      >
                        <span>{b._count?.rooms || 0} Registered Units</span>
                        <ArrowRight size={12} />
                      </button>
                    </td>
                    <td className="py-4 px-4 text-right space-x-1">
                      <button
                        onClick={() => { setSelectedBuilding(b); setIsModalOpen(true); }}
                        className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Edit size={15} />
                      </button>
                      <button
                        onClick={() => handleDelete(b.id)}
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

      <BuildingFormModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setSelectedBuilding(null); }}
        onSuccess={fetchBuildings}
        buildingToEdit={selectedBuilding}
      />
    </div>
  );
}