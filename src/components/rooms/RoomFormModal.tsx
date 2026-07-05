"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Loader2, Plus, Trash2, AlertCircle } from "lucide-react";

interface Building {
  buildingId: number;
  name:       string;
  code:       string;
}

interface RoomEquipmentItem {
  equipmentId?: number;
  equipmentName: string;
  quantity:      number;
}

interface Room {
  roomId:     number;
  roomNumber: string;
  buildingId: number;
  roomType:   "lecture_hall" | "lab" | "seminar_room" | "auditorium";
  capacity:   number;
  isActive:   boolean;
  equipment?: RoomEquipmentItem[];
}

interface RoomFormModalProps {
  isOpen:      boolean;
  onClose:     () => void;
  onSuccess:   () => void;
  roomToEdit?: Room | null;
}

const ROOM_TYPES = [
  { value: "lecture_hall", label: "Lecture Hall" },
  { value: "lab",           label: "Lab" },
  { value: "seminar_room",  label: "Seminar Room" },
  { value: "auditorium",    label: "Auditorium" },
] as const;

export default function RoomFormModal({
  isOpen,
  onClose,
  onSuccess,
  roomToEdit,
}: RoomFormModalProps) {
  const [formData, setFormData] = useState({
    roomNumber: "",
    buildingId: 0,
    roomType:   "lecture_hall" as Room["roomType"],
    capacity:   30,
  });

  const [equipmentList, setEquipmentList] = useState<RoomEquipmentItem[]>([]);
  const [newEquipName,  setNewEquipName]  = useState("");
  const [newEquipQty,   setNewEquipQty]   = useState(1);

  const [buildings,       setBuildings]       = useState<Building[]>([]);
  const [buildingsLoading, setBuildingsLoading] = useState(false);
  const [buildingsError,  setBuildingsError]  = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error,      setError]      = useState<string | null>(null);

  const submitLockRef = useRef(false);

  // Fetch buildings on modal open, with AbortController for clean teardown.
  useEffect(() => {
    if (!isOpen) return;

    setBuildingsLoading(true);
    setBuildingsError(null);

    const controller = new AbortController();
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    const token = match ? match[2] : "";
    const role  = localStorage.getItem("role") || "ADMIN";

    fetch("/api/buildings", {
      headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.success && Array.isArray(res.data)) {
          setBuildings(res.data);
        } else {
          setBuildingsError(res.message || "Failed to load buildings.");
        }
      })
      .catch((err) => {
        if (err.name === "AbortError") return;
        setBuildingsError("Network error while loading buildings.");
      })
      .finally(() => setBuildingsLoading(false));

    return () => controller.abort();
  }, [isOpen]);

  // Sync form state on edit/open
  useEffect(() => {
    if (roomToEdit) {
      setFormData({
        roomNumber: roomToEdit.roomNumber,
        buildingId: roomToEdit.buildingId,
        roomType:   roomToEdit.roomType,
        capacity:   roomToEdit.capacity,
      });
      setEquipmentList(
        (roomToEdit.equipment ?? []).map((e) => ({
          equipmentId:   e.equipmentId,
          equipmentName: e.equipmentName,
          quantity:      e.quantity,
        }))
      );
    } else {
      setFormData({ roomNumber: "", buildingId: 0, roomType: "lecture_hall", capacity: 30 });
      setEquipmentList([]);
    }
    setNewEquipName("");
    setNewEquipQty(1);
    setError(null);
  }, [roomToEdit, isOpen]);

  if (!isOpen) return null;

  const handleAddEquipment = () => {
    const trimmedName = newEquipName.trim();
    if (!trimmedName) {
      setError("Enter an equipment name before adding it.");
      return;
    }
    if (equipmentList.some((e) => e.equipmentName.toLowerCase() === trimmedName.toLowerCase())) {
      setError("This equipment is already in the list.");
      return;
    }
    if (newEquipQty < 1) {
      setError("Quantity must be at least 1.");
      return;
    }
    setEquipmentList([...equipmentList, { equipmentName: trimmedName, quantity: newEquipQty }]);
    setNewEquipName("");
    setNewEquipQty(1);
    setError(null);
  };

  const handleRemoveEquipment = (index: number) => {
    setEquipmentList(equipmentList.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    if (!formData.buildingId) {
      setError("Please select a building.");
      setSubmitting(false);
      submitLockRef.current = false;
      return;
    }

    const url    = roomToEdit ? `/api/rooms?id=${roomToEdit.roomId}` : "/api/rooms";
    const method = roomToEdit ? "PUT" : "POST";

    try {
      const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
      const token = match ? match[2] : "";
      const role  = localStorage.getItem("role") || "ADMIN";

      const payload = {
        roomNumber: formData.roomNumber.trim(),
        buildingId: formData.buildingId,
        roomType:   formData.roomType,
        capacity:   Number(formData.capacity),
        equipment:  equipmentList.map((e) => ({
          equipmentName: e.equipmentName,
          quantity:      e.quantity,
        })),
      };

      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
        body: JSON.stringify(payload),
      });

      const resData = await response.json();
      if (!response.ok || !resData.success) {
        throw new Error(resData.message || "Failed to save room.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "An error occurred while saving the room.");
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">

        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <h3 className="text-[14px] font-bold text-gray-950">
            {roomToEdit ? "Edit Room" : "Create New Room"}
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

          {buildingsError && (
            <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-100 text-amber-700 text-[12px] font-medium rounded-xl">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{buildingsError}</span>
            </div>
          )}

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Building *
            </label>
            <select
              required
              value={formData.buildingId}
              disabled={buildingsLoading}
              onChange={(e) => setFormData({ ...formData, buildingId: Number(e.target.value) })}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all disabled:bg-gray-50 disabled:text-gray-400"
            >
              <option value={0} disabled>
                {buildingsLoading ? "Loading buildings..." : "Select a building"}
              </option>
              {buildings.map((b) => (
                <option key={b.buildingId} value={b.buildingId}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Room Number *
              </label>
              <input
                type="text"
                required
                placeholder="e.g., 101, A2"
                value={formData.roomNumber}
                onChange={(e) => setFormData({ ...formData, roomNumber: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Room Type *
              </label>
              <select
                required
                value={formData.roomType}
                onChange={(e) => setFormData({ ...formData, roomType: e.target.value as Room["roomType"] })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all"
              >
                {ROOM_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Capacity *
            </label>
            <input
              type="number"
              required
              min={1}
              value={formData.capacity}
              onChange={(e) => setFormData({ ...formData, capacity: Number(e.target.value) })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Equipment
            </label>

            {equipmentList.length > 0 && (
              <div className="space-y-1.5 mb-2">
                {equipmentList.map((eq, idx) => (
                  <div
                    key={`${eq.equipmentName}-${idx}`}
                    className="flex items-center justify-between px-3 py-2 rounded-lg bg-gray-50 border border-gray-100"
                  >
                    <span className="text-[12px] font-medium text-gray-700">
                      {eq.equipmentName} <span className="text-gray-400">× {eq.quantity}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveEquipment(idx)}
                      className="text-gray-400 hover:text-red-500 transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Equipment name"
                value={newEquipName}
                onChange={(e) => setNewEquipName(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-[12px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
              <input
                type="number"
                min={1}
                value={newEquipQty}
                onChange={(e) => setNewEquipQty(Number(e.target.value))}
                className="w-16 px-2 py-2 rounded-lg border border-gray-200 text-[12px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
              <button
                type="button"
                onClick={handleAddEquipment}
                className="px-3 py-2 rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200 transition-all"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-50">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-gray-200 text-gray-600 rounded-xl text-[13px] font-bold hover:bg-gray-50 transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || buildingsLoading}
              className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] shadow-[0_4px_12px_rgba(59,150,255,0.15)] transition-all flex items-center gap-2 disabled:bg-blue-300 disabled:cursor-not-allowed"
            >
              {submitting ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>{roomToEdit ? "Save Changes" : "Create Room"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}