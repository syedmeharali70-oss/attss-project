"use client";

import { useEffect, useState } from "react";
import { Calendar, Sliders, Info, Play } from "lucide-react";


export default function TimetablePage() {
  const [role, setRole] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // Client-side par user role fetch karein
    const userRole = localStorage.getItem("role");
    setRole(userRole);
    
    // Agar database khali hai toh admin ko error dikhane ke liye base logic (for testing)
    if (userRole === "ADMIN") {
      setError("POST generate: No active datasets found to calculate scheduling slots.");
    }
  }, []);

  const handleGenerateTimetable = async () => {
    setLoading(true);
    // TODO: Engine API Call (api/timetable/generate) will go here
    setTimeout(() => setLoading(false), 1500);
  };

  // 🕒 Mock Data: Days aur Time slots timetable grid ke liye
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  const timeSlots = ["09:00 - 10:30", "10:45 - 12:15", "12:30 - 02:00", "02:30 - 04:00"];

  return (
    <div className="space-y-6">
      
      {/* ======================================================= */}
      {/* 👑 ADMIN PANEL VIEW ONLY                                */}
      {/* ======================================================= */}
      {role === "ADMIN" && (
        <>
          {/* Master Control Header */}
          <div className="flex justify-between items-center bg-white p-6 rounded-xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
                <Sliders size={22} />
              </div>
              <div>
                <h2 className="text-[16px] font-bold text-gray-950">Master Schedule Control</h2>
                <p className="text-[12px] text-gray-400 font-medium">Automate and view institutional slots mapping safely</p>
              </div>
            </div>
            <button 
              onClick={handleGenerateTimetable}
              disabled={loading}
              className="bg-[#3B96FF] text-white px-5 py-2.5 rounded-xl text-[13px] font-semibold hover:bg-[#2585FA] transition-all flex items-center gap-2 shadow-[0_4px_12px_rgba(59,150,255,0.2)] disabled:opacity-50"
            >
              {loading ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                  <span>Generating Slots...</span>
                </>
              ) : (
                <>
                  
                  <Play size={14} className="fill-white text-white" />
                  <span>Auto-Generate Timetable</span>
                </>
              )}
            </button>
          </div>

          {/* Database Alert Warning Box */}
          {error && (
            <div className="bg-red-50 border border-red-100 text-red-600 px-5 py-4 rounded-xl text-[13px] font-medium flex items-center gap-3 shadow-[0_4px_12px_rgba(239,68,68,0.02)]">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></span>
              <strong>Error:</strong> {error}
            </div>
          )}
        </>
      )}

      {/* ======================================================= */}
      {/* 🎓 STUDENT PANEL VIEW ONLY                              */}
      {/* ======================================================= */}
      {role === "STUDENT" && (
        <div className="bg-gradient-to-r from-[#3B96FF] to-[#2585FA] p-6 rounded-2xl text-white shadow-[0_8px_32px_rgba(59,150,255,0.15)]">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-white/10 backdrop-blur-md rounded-xl text-white">
              <Calendar size={22} />
            </div>
            <div>
              <h2 className="text-[18px] font-bold tracking-wide">Official Class Timetable</h2>
              <p className="text-[12px] text-blue-100 font-medium opacity-90">View your generated conflict-free semester timeline schedule</p>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================= */}
      {/* 📊 CORE TIMETABLE DISPLAY GRID (Shared View)             */}
      {/* ======================================================= */}
      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
        
        {/* Dynamic Matrix View Header */}
        <div className="mb-6 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-gray-950">Weekly Schedule Matrix</h3>
          <span className="text-[11px] font-semibold text-gray-400 bg-gray-50 border border-gray-100 px-3 py-1 rounded-full">
            Fall Semester Status: Active
          </span>
        </div>

        {/* Real-Life Empty Grid Placeholder */}
        {/* Jab database me timetable generate nahi hua hoga, toh yeh view aayega */}
        <div className="flex flex-col items-center justify-center py-16 text-center border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50 p-6">
          <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center text-gray-400 mb-4">
            <Info size={20} />
          </div>
          <h4 className="text-[14px] font-bold text-gray-800 mb-1">No Schedule Matrix Records Found</h4>
          <p className="text-[12px] text-gray-400 max-w-sm font-medium">
            {role === "ADMIN" 
              ? "Please ensure base components (Rooms, Courses, Faculty Allocations) are fully seeded before generating."
              : "The university management has not published the schedule matrix for your section group yet."
            }
          </p>
        </div>

      </div>

    </div>
  );
}