"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import RoomFormModal from "@/components/rooms/RoomFormModal";
import { DoorOpen, Plus, Trash2, Edit, ChevronLeft } from "lucide-react";

interface Building {
  id: number;
  buildingName: string;
}

interface Room {
  id: number;
  buildingId: number;
  roomName: string;
  roomNumber: string;
  capacity: number;
  type: "LECTURE_ROOM" | "LAB";
  floorNumber: number;
  equipment?: string;
  isAvailable: boolean;
  building?: Building;
}

export default function RoomsPage() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  
  const searchParams = useSearchParams();
  const router = useRouter();
  const contextBuildingId = searchParams.get("buildingId");

  const [typeFilter, setTypeFilter] = useState<string>("ALL");

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const fetchRooms = useCallback(async () => {
    setLoading(true);
    try {
      const token = getAuthToken();
      const role = typeof window !== "undefined" ? localStorage.getItem("role") || "ADMIN" : "ADMIN";

      // Context-aware dynamic pipeline linking URL searches
      let apiUrl = "/api/rooms";
      if (contextBuildingId) {
        apiUrl += `?buildingId=${contextBuildingId}`;
      }

      const res = await fetch(apiUrl, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
          "x-user-role": role
        }
      });

      const result = await res.json();
      
      if (result.success && Array.isArray(result.data)) {
        let filteredData = result.data;
        
        if (typeFilter !== "ALL") {
          filteredData = filteredData.filter((r: Room) => {
            if (!r.type) return false;
            const itemType = String(r.type).trim().toUpperCase();
            const filterValue = typeFilter.trim().toUpperCase();
            return itemType.includes(filterValue) || filterValue.includes(itemType);
          });
        }
        setRooms(filteredData);
      } else {
        setRooms([]);
      }
    } catch (err) {
      console.error("Failed fetching rooms infrastructure data", err);
      setRooms([]);
    } finally {
      setLoading(false);
    }
  }, [typeFilter, contextBuildingId]);

  useEffect(() => {
    fetchRooms();
  }, [fetchRooms]);

  const toggleAvailability = async (room: Room) => {
    try {
      const token = getAuthToken();
      const role = typeof window !== "undefined" ? localStorage.getItem("role") || "ADMIN" : "ADMIN";

      const res = await fetch(`/api/rooms?id=${room.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
          "x-user-role": role
        },
        body: JSON.stringify({ isAvailable: !room.isAvailable })
      });

      if (res.ok) fetchRooms();
    } catch (err) {
      alert("Error updating availability state.");
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to deactivate this room layout?")) return;
    try {
      const token = getAuthToken();
      const role = typeof window !== "undefined" ? localStorage.getItem("role") || "ADMIN" : "ADMIN";

      const res = await fetch(`/api/rooms?id=${id}`, {
        method: "DELETE",
        headers: {
          "Authorization": `Bearer ${token}`,
          "x-user-role": role
        }
      });

      if (res.ok) {
        fetchRooms();
      } else {
        const result = await res.json();
        alert(result.message || "Deactivation constraints constraint triggered.");
      }
    } catch (err) {
      alert("Error handling infrastructure deactivation.");
    }
  };

  return (
    <div className="space-y-8 text-gray-700">
      {/* Dynamic Context Breadcrumb */}
      {contextBuildingId && (
        <button 
          onClick={() => router.push("/buildings")}
          className="flex items-center gap-1.5 text-[12px] font-bold text-gray-400 hover:text-[#3B96FF] transition-all"
        >
          <ChevronLeft size={16} />
          <span>Back to Structural Blocks Panel</span>
        </button>
      )}

      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <DoorOpen size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">
              {contextBuildingId ? `Focused Room Allocation [Block Index: ${contextBuildingId}]` : "Rooms & Infrastructure Layout"}
            </h2>
            <p className="text-[12px] text-gray-400 font-medium">Manage structural resources, tracking capacity and equipment specs</p>
          </div>
        </div>
        <button
          onClick={() => { setSelectedRoom(null); setIsModalOpen(true); }}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
        >
          <Plus size={16} />
          <span>Register Room Space</span>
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
            <option value="ALL">All Configurations</option>
            <option value="LECTURE_ROOM">Lecture Rooms</option>
            <option value="LAB">Labs / Practical Resources</option>
          </select>
        </div>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-gray-950">Active Layout Registry</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Total Check: {rooms.length} Structural Allocation Nodes
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading database structure grids...
          </div>
        ) : rooms.length === 0 ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No rooms tracked matching criteria. Open blueprint panels above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">No / Title</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Mapping Specs</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Equipment Context</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Status</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {rooms.map((room) => (
                  <tr key={room.id} className="hover:bg-gray-50/60 transition-colors group">
                    <td className="py-3.5 px-4">
                      <span className="text-[#3B96FF] font-bold block">{room.roomNumber}</span>
                      <span className="text-[11px] text-gray-400 block font-normal">{room.roomName}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="space-y-1">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-block ${
                          String(room.type).toUpperCase().includes("LAB") 
                            ? "bg-cyan-50 text-cyan-600 border border-cyan-100"
                            : "bg-emerald-50 text-emerald-600 border border-emerald-100"
                        }`}>
                          {room.type ? String(room.type).replace("_", " ") : "N/A"}
                        </span>
                        <span className="text-[11px] text-gray-500 block font-medium">
                          B{room.buildingId} ({room.building?.buildingName || "Main Block"}) — Floor {room.floorNumber}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-gray-900 block font-bold text-[12px]">{room.capacity} seats</span>
                      <span className="text-[10px] text-gray-400 font-normal max-w-[120px] block truncate mx-auto" title={room.equipment}>
                        {room.equipment || "No hardware tagged"}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button onClick={() => toggleAvailability(room)} className="text-gray-400 hover:text-[#3B96FF]">
                        {room.isAvailable ? (
                          <span className="text-emerald-600 bg-emerald-50 border border-emerald-100 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center justify-center max-w-[75px] mx-auto">Active</span>
                        ) : (
                          <span className="text-red-500 bg-red-50 border border-red-100 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center justify-center max-w-[75px] mx-auto">Disabled</span>
                        )}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-1">
                      <button onClick={() => { setSelectedRoom(room); setIsModalOpen(true); }} className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all">
                        <Edit size={15} />
                      </button>
                      <button onClick={() => handleDelete(room.id)} className="p-1.5 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all">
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

      <RoomFormModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setSelectedRoom(null); }}
        onSuccess={fetchRooms}
        roomToEdit={selectedRoom}
      />
    </div>
  );
}