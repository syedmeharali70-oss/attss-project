"use client";

/**
 * src/app/(student)/student/courses/page.tsx
 *
 * Student Courses — informs students that their enrolled courses are
 * visible through the My Timetable page, and links there directly.
 *
 * The schema has no Student → Section relationship, so there is no
 * way to automatically resolve which courses a student is enrolled in
 * without the student first identifying their section. The timetable
 * page already provides this in full context (day, time, room, faculty).
 * A duplicate listing here would show less information.
 *
 * Auth pattern: matches student_dashboard_page.tsx exactly.
 * RBAC: STUDENT + ADMIN. Middleware is the primary enforcer.
 */

import React, { useEffect, useState } from "react";
import Link        from "next/link";
import { useRouter }    from "next/navigation";
import { BookOpen, ArrowRight, LayoutGrid } from "lucide-react";
import { getHomeRoute } from "@/lib/auth/homeRoutes";

export default function StudentCoursesPage() {
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);

  // ── Auth — matches student_dashboard_page.tsx ─────────────────────────────
  useEffect(() => {
    const role = localStorage.getItem("role")?.toUpperCase();
    if (role !== "STUDENT" && role !== "ADMIN") {
      router.replace(getHomeRoute(role));
      return;
    }
    setAuthChecked(true);
  }, [router]);

  if (!authChecked) return null;

  return (
    <div className="space-y-6 text-gray-700">

      {/* Page header */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-[#EEF5FF] flex items-center justify-center">
          <BookOpen size={18} className="text-[#3B96FF]" />
        </div>
        <div>
          <h1 className="text-[18px] font-bold text-gray-950">My Courses</h1>
          <p className="text-[12px] text-gray-400 mt-0.5">
            Courses scheduled for your section
          </p>
        </div>
      </div>

      {/* Info card */}
      <div className="bg-white rounded-2xl border border-gray-100
                      shadow-[0_4px_24px_rgba(0,0,0,0.01)] p-8
                      flex flex-col items-center text-center">
        <div className="w-14 h-14 rounded-2xl bg-[#EEF5FF] flex items-center
                        justify-center mb-4">
          <LayoutGrid size={26} className="text-[#3B96FF]" />
        </div>
        <h2 className="text-[15px] font-bold text-gray-800 mb-2">
          View your courses in the timetable
        </h2>
        <p className="text-[13px] text-gray-400 max-w-[360px] leading-relaxed mb-6">
          Your enrolled courses are shown on your timetable, together with
          the day, time, room, and assigned faculty for each class. Select
          your section there to see your full schedule.
        </p>
        <Link
          href="/timetable"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl
                     bg-[#3B96FF] text-white text-[13px] font-semibold
                     hover:bg-[#2585FA] transition-colors
                     shadow-[0_4px_14px_rgba(59,150,255,0.3)]"
        >
          Go to My Timetable
          <ArrowRight size={14} />
        </Link>
      </div>

    </div>
  );
}