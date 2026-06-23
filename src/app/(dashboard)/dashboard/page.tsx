"use client";

import { useEffect, useState } from "react";
import { BookOpen, Users, Calendar } from "lucide-react";

export default function DashboardPage() {
  const [role, setRole] = useState<string | null>(null);

  useEffect(() => {
    setRole(localStorage.getItem("role"));
  }, []);

  const stats = [
    { title: "Total Courses", count: "12", icon: BookOpen, color: "bg-blue-500" },
    { title: "Total Faculty", count: "8", icon: Users, color: "bg-purple-500" },
    { title: "Schedules Generated", count: "3", icon: Calendar, color: "bg-green-500" },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-[24px] font-bold text-[#2C3A4B]">
          Welcome Back, {role === "ADMIN" ? "Administrator" : role === "FACULTY" ? "Teacher" : "Student"}!
        </h1>
        <p className="text-[13px] text-gray-400 mt-1">
          {role === "ADMIN" 
            ? "You have full access to manage courses, users, and trigger the timetable engine."
            : role === "FACULTY"
            ? "Here you can check your assigned classes, sections, and customized weekly timetable."
            : "View your classes, timings, and classroom locations for the current semester."}
        </p>
      </div>

      {/* Stats Cards - Sirf ADMIN ya FACULTY ko dikhana chahein toh check laga sakte hain */}
      {role === "ADMIN" && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-fade-in">
          {stats.map((stat, i) => {
            const Icon = stat.icon;
            return (
              <div key={i} className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_10px_30px_rgba(0,0,0,0.02)] flex items-center justify-between">
                <div>
                  <p className="text-[13px] font-bold text-gray-400 uppercase tracking-wider">{stat.title}</p>
                  <h3 className="text-3xl font-extrabold text-gray-800 mt-2">{stat.count}</h3>
                </div>
                <div className={`w-12 h-12 rounded-xl ${stat.color} text-white flex items-center justify-center shadow-lg shadow-gray-100`}>
                  <Icon size={22} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* General Card */}
      <div className="bg-white p-8 rounded-2xl border border-gray-100 shadow-[0_10px_30px_rgba(0,0,0,0.02)]">
        <h3 className="text-[16px] font-bold text-gray-800 mb-2">System Notice</h3>
        <p className="text-[13px] text-gray-400">
          {role === "ADMIN" 
            ? "Ensure all room capacities and course preferences are updated before clicking 'Generate Timetable'."
            : "If there's a clash in your dynamic schedule, please contact the administrator room immediately."}
        </p>
      </div>
    </div>
  );
}