"use client";

import React, { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { X, Loader2, Plus } from "lucide-react";

interface BuildingItem {
  id: number;
  buildingName: string;
  buildingCode: string;
}

interface RoomFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  roomToEdit?: any;
}

export default function RoomFormModal({ isOpen, onClose, onSuccess, roomToEdit }: RoomFormModalProps) {
  const searchParams = useSearchParams();
  const contextBuildingId = searchParams.get("buildingId");

  const [formData, setFormData] = useState({
    buildingId: "",
    roomName: "",
    roomNumber: "",
    capacity: 60,
    type: "LECTURE_ROOM",
    floorNumber: 1,
    equipment: ""
  });

  const [buildingsList, setBuildingsList] = useState<BuildingItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Synchronize structural properties listings for selecting dropdown entities safely
  useEffect(() => {
    async function loadBuildingsContext() {
      try {
        const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
        const token = match ? match[2] : "";
        const role = localStorage.getItem("role") || "ADMIN";

        const res = await fetch("/api/buildings", {
          method: "GET",
          headers: {
            "Authorization": `Bearer ${token}`,
            "x-user-role": role
          }
        });
        const result = await res.json();
        if (result.success && Array.isArray(result.data)) {
          setBuildingsList(result.data);
        }
      } catch (err) {
        console.error("Failed loading reference buildings properties metadata", err);
      }
    }
    if (isOpen) {
      loadBuildingsContext();
    }
  }, [isOpen]);

  useEffect(() => {
    if (roomToEdit) {
      setFormData({
        buildingId: String(roomToEdit.buildingId),
        roomName: roomToEdit.roomName,
        roomNumber: roomToEdit.roomNumber,
        capacity: roomToEdit.capacity,
        type: roomToEdit.type,
        floorNumber: roomToEdit.floorNumber,
        equipment: roomToEdit.equipment || ""
      });
    } else {
      setFormData({
        buildingId: contextBuildingId || "",
        roomName: "",
        roomNumber: "",
        capacity: 60,
        type: "LECTURE_ROOM",
        floorNumber: 1,
        equipment: ""
      });
    }
  }, [roomToEdit, isOpen, contextBuildingId]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const url = roomToEdit ? `/api/rooms?id=${roomToEdit.id}` : "/api/rooms";
    const method = roomToEdit ? "PUT" : "POST";

    const getAuthToken = () => {
      if (typeof window === "undefined") return "";
      const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
      return match ? match[2] : "";
    };

    try {
      const token = getAuthToken();
      const role = typeof window !== "undefined" ? localStorage.getItem("role") || "ADMIN" : "ADMIN";

      const payload = {
        buildingId: Number(formData.buildingId),
        roomName: formData.roomName.trim(),
        roomNumber: formData.roomNumber.trim().toUpperCase(),
        capacity: Number(formData.capacity),
        type: formData.type,
        floorNumber: Number(formData.floorNumber),
        equipment: formData.equipment.trim() || undefined
      };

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
        throw new Error(resData.message || "Failed to finalize spatial database allocation blueprints.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "Something went wrong inside server pipeline.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700 animate-in fade-in zoom-in-95 duration-150">
        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <h3 className="text-[14px] font-bold text-gray-950">
            {roomToEdit ? "Modify Structural Allocation Node" : "Configure Space Units"}
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && <div className="p-3 bg-red-50 border border-red-100 text-red-600 text-[12px] font-medium rounded-xl">{error}</div>}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Target Building Association *</label>
              <select
                required
                value={formData.buildingId}
                onChange={(e) => setFormData({ ...formData, buildingId: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-semibold bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF]"
              >
                <option value="">Select Building Block</option>
                {buildingsList.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.buildingName} ({b.buildingCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Floor Level</label>
              <input
                type="number"
                required
                value={formData.floorNumber}
                onChange={(e) => setFormData({ ...formData, floorNumber: Number(e.target.value) })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Room Identifier Label *</label>
            <input
              type="text"
              required
              placeholder="e.g., Block A - Room 10"
              value={formData.roomName}
              onChange={(e) => setFormData({ ...formData, roomName: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Room Number *</label>
              <input
                type="text"
                required
                placeholder="e.g., LR-10"
                value={formData.roomNumber}
                onChange={(e) => setFormData({ ...formData, roomNumber: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Max Capacity *</label>
              <input
                type="number"
                required
                value={formData.capacity}
                onChange={(e) => setFormData({ ...formData, capacity: Number(e.target.value) })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Room Classification Type</label>
            <select
              value={formData.type}
              onChange={(e) => setFormData({ ...formData, type: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-semibold bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF]"
            >
              <option value="LECTURE_ROOM">LECTURE ROOM</option>
              <option value="LAB">LAB (PRACTICAL RESOURCE)</option>
            </select>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Installed Hardware / Equipment</label>
            <input
              type="text"
              placeholder="e.g., Smart Projector, Sound System, Workstations"
              value={formData.equipment}
              onChange={(e) => setFormData({ ...formData, equipment: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-50 bg-white">
            <button type="button" onClick={onClose} className="px-4 py-2 border border-gray-200 text-gray-600 rounded-xl text-[13px] font-bold hover:bg-gray-50">
              Cancel
            </button>
            <button type="submit" disabled={loading} className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] flex items-center gap-2">
              {loading ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>{roomToEdit ? "Save Configuration" : "Register Units"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}