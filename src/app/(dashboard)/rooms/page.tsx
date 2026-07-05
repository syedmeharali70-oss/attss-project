"use client";

import React, { useState, useEffect, useCallback } from "react";
import RoomFormModal from "@/components/rooms/RoomFormModal";
import { DoorOpen, Plus, Trash2, Edit, AlertCircle } from "lucide-react";

interface RoomEquipmentItem {
  equipmentId:   number;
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
  building?: {
    buildingId: number;
    name:       string;
    code:       string;
  };
  equipment?: RoomEquipmentItem[];
  _count?: {
    timetableEntries:         number;
    sectionCourseAssignments: number;
  };
}

const ROOM_TYPE_LABELS: Record<string, string> = {
  lecture_hall: "Lecture Hall",
  lab:          "Lab",
  seminar_room: "Seminar Room",
  auditorium:   "Auditorium",
};

const ROOM_TYPE_COLORS: Record<string, string> = {
  lecture_hall: "bg-blue-50 text-blue-600 border-blue-100",
  lab:          "bg-orange-50 text-orange-600 border-orange-100",
  seminar_room: "bg-purple-50 text-purple-600 border-purple-100",
  auditorium:   "bg-emerald-50 text-emerald-600 border-emerald-100",
};

export default function RoomsPage() {
  const [rooms,        setRooms]        = useState<Room[]>([]);
  const [loading,      setLoading]      = useState(true);
  const [fetchError,   setFetchError]   = useState<string | null>(null);
  const [isModalOpen,  setIsModalOpen]  = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const fetchRooms = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch("/api/rooms", {
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
      });

      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setRooms(result.data);
      } else {
        setRooms([]);
        setFetchError(result.message || "Failed to load rooms.");
      }
    } catch (err) {
      console.error("Failed to fetch rooms", err);
      setRooms([]);
      setFetchError("Network error while loading rooms.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRooms();
  }, [fetchRooms]);

  const toggleActive = async (room: Room) => {
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/rooms?id=${room.roomId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
        body: JSON.stringify({ isActive: !room.isActive }),
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchRooms();
      } else {
        alert(result.message || "Failed to update room status.");
      }
    } catch {
      alert("Network error while updating room status.");
    }
  };

  const handleDelete = async (roomId: number) => {
    if (!confirm("Delete this room? This cannot be undone.")) return;
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/rooms?id=${roomId}`, {
        method:  "DELETE",
        headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchRooms();
      } else {
        alert(result.message || "Unable to delete this room.");
      }
    } catch {
      alert("Network error while deleting the room.");
    }
  };

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <DoorOpen size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Rooms</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Manage rooms, capacities, and equipment across all buildings
            </p>
          </div>
        </div>
        <button
          onClick={() => { setSelectedRoom(null); setIsModalOpen(true); }}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
        >
          <Plus size={16} />
          <span>Create Room</span>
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
          <h3 className="text-[14px] font-bold text-gray-950">Room Registry</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Total Rooms: {rooms.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading rooms...
          </div>
        ) : rooms.length === 0 && !fetchError ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No rooms found. Create one to get started.
          </div>
        ) : rooms.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Room</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Building</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Type</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Capacity</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Equipment</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Status</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {rooms.map((room) => (
                  <tr key={room.roomId} className="hover:bg-gray-50/60 transition-colors group">
                    <td className="py-3.5 px-4">
                      <span className="text-[#3B96FF] font-bold text-[14px] block">{room.roomNumber}</span>
                      <span className="text-[11px] text-gray-400 block font-normal">ID #{room.roomId}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="text-[12px] font-bold text-gray-700 block">{room.building?.code ?? "—"}</span>
                      <span className="text-[11px] text-gray-400 font-normal">{room.building?.name ?? "—"}</span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border inline-block ${ROOM_TYPE_COLORS[room.roomType] ?? ""}`}>
                        {ROOM_TYPE_LABELS[room.roomType] ?? room.roomType}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {room.capacity}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {room.equipment?.length ?? 0}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button onClick={() => toggleActive(room)}>
                        {room.isActive ? (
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
                        onClick={() => { setSelectedRoom(room); setIsModalOpen(true); }}
                        className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Edit size={15} />
                      </button>
                      <button
                        onClick={() => handleDelete(room.roomId)}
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

      <RoomFormModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setSelectedRoom(null); }}
        onSuccess={fetchRooms}
        roomToEdit={selectedRoom}
      />
    </div>
  );
}