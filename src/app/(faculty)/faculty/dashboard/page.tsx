"use client";

/**
 * src/app/(faculty)/faculty/dashboard/page.tsx
 *
 * Faculty Dashboard — landing page for FACULTY users after login.
 *
 * KPI wiring strategy (O1):
 *   1. GET /api/faculty/me          → facultyId
 *   2. GET /api/published-timetables → most recent termId
 *   3. GET /api/timetable/[termId]/by-faculty/[facultyId]
 *      → derive: assigned courses, sections, today's classes, this week total
 *
 * All KPIs come from a single timetable fetch after the two identity
 * resolutions. Null values show "—" via KpiCard's built-in handling.
 *
 * RBAC: FACULTY + ADMIN allowed. Middleware is the primary enforcer.
 */

import React, { useEffect, useState } from "react";
import Link                           from "next/link";
import { useRouter }                  from "next/navigation";
import {
  Users, BookOpen, Calendar, Clock,
  CalendarDays, Zap,
  AlertCircle, ArrowRight, LayoutGrid,
} from "lucide-react";
import KpiCard         from "@/components/analytics/KpiCard";
import { apiFetch }    from "@/lib/apiFetch";
import { getHomeRoute } from "@/lib/auth/homeRoutes";

// ── Sub-components (unchanged) ────────────────────────────────────────────────

function EmptyState({
  icon: Icon,
  title,
  description,
}: {
  icon:        React.ElementType;
  title:       string;
  description: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-10 text-center">
      <div className="w-12 h-12 rounded-2xl bg-gray-50 border border-gray-100
                      flex items-center justify-center mb-3">
        <Icon size={22} className="text-gray-300" />
      </div>
      <p className="text-[13px] font-semibold text-gray-400">{title}</p>
      <p className="text-[11px] text-gray-300 mt-1 max-w-[260px]">{description}</p>
    </div>
  );
}

function SectionCard({
  title,
  icon: Icon,
  iconBg,
  iconColor,
  action,
  children,
}: {
  title:     string;
  icon:      React.ElementType;
  iconBg:    string;
  iconColor: string;
  action?:   React.ReactNode;
  children:  React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100
                    shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4
                      border-b border-gray-50">
        <div className="flex items-center gap-2.5">
          <div className={`p-1.5 rounded-lg ${iconBg}`}>
            <Icon size={15} className={iconColor} />
          </div>
          <h3 className="text-[13px] font-bold text-gray-800">{title}</h3>
        </div>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

// ── Quick actions config (unchanged) ─────────────────────────────────────────

const QUICK_ACTIONS = [
  {
    label: "My Timetable",
    href:  "/timetable",
    icon:  Calendar,
    bg:    "bg-[#EEF5FF]",
    color: "text-[#3B96FF]",
  },
  {
    label: "Availability",
    href:  "/faculty/availability",
    icon:  Clock,
    bg:    "bg-amber-50",
    color: "text-amber-600",
  },
  {
    label: "Profile",
    href:  "/faculty/profile",
    icon:  Users,
    bg:    "bg-emerald-50",
    color: "text-emerald-600",
  },
] as const;

// ── KPI type ──────────────────────────────────────────────────────────────────

interface AssignedCourse {
  courseId:   number;
  courseCode: string;
  courseName: string;
  courseType: string;
  sections:   string[];   // e.g. ["BS-SE Sem 3 A", "BS-SE Sem 3 B"]
}

interface FacultyKpis {
  courses:        number;
  sections:       number;
  today:          number;
  week:           number;
  termLabel:      string;
  assignedCourses: AssignedCourse[];
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function FacultyDashboardPage() {
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const [userName,    setUserName]    = useState("Faculty");
  const [kpis,        setKpis]        = useState<FacultyKpis | null>(null);

  // ── Auth — unchanged pattern ───────────────────────────────────────────────
  useEffect(() => {
    const role = localStorage.getItem("role")?.toUpperCase();
    if (role !== "FACULTY" && role !== "ADMIN") {
      router.replace(getHomeRoute(role));
      return;
    }
    const stored = localStorage.getItem("name");
    if (stored) setUserName(stored.split(" ")[0]);
    setAuthChecked(true);
  }, [router]);

  // ── KPI fetch: faculty/me → published-timetables → by-faculty ────────────
  useEffect(() => {
    if (!authChecked) return;
    let cancelled = false;

    (async () => {
      try {
        // Step 1: resolve facultyId
        const meRes  = await apiFetch("/api/faculty/me");
        const meJson = await meRes.json();
        if (cancelled || !meJson.success || typeof meJson.data?.facultyId !== "number") return;
        const facultyId = meJson.data.facultyId as number;

        // Step 2: get most recently published term
        const pubRes  = await apiFetch("/api/published-timetables");
        const pubJson = await pubRes.json();
        if (cancelled || !pubJson.success || !Array.isArray(pubJson.data) || pubJson.data.length === 0) return;
        const { termId, termLabel } = pubJson.data[0] as { termId: number; termLabel: string };

        // Step 3: fetch timetable entries for this faculty in that term
        const ttRes  = await apiFetch(`/api/timetable/${termId}/by-faculty/${facultyId}`);
        const ttJson = await ttRes.json();
        if (cancelled || !ttJson.success || !Array.isArray(ttJson.data?.entries)) return;

        const entries: {
          courseId:   number;
          courseCode: string;
          courseName: string;
          courseType: string;
          sectionId:     number;
          sectionLabel:  string;
          semesterNumber: number;
          programCode:   string;
          dayOfWeek: string;
        }[] = ttJson.data.entries;

        const today      = new Date().toLocaleDateString("en-US", { weekday: "long" });
        const courses    = new Set(entries.map((e) => e.courseId)).size;
        const sections   = new Set(entries.map((e) => e.sectionId)).size;
        const todayCount = entries.filter((e) => e.dayOfWeek === today).length;
        const weekTotal  = entries.length;

        // Build assigned courses list — group by courseId, collect unique sections
        const courseMap = new Map<number, AssignedCourse>();
        for (const e of entries) {
          const sectionLabel = `${e.programCode} Sem ${e.semesterNumber} ${e.sectionLabel}`;
          if (!courseMap.has(e.courseId)) {
            courseMap.set(e.courseId, {
              courseId:   e.courseId,
              courseCode: e.courseCode,
              courseName: e.courseName,
              courseType: e.courseType,
              sections:   [],
            });
          }
          const course = courseMap.get(e.courseId)!;
          if (!course.sections.includes(sectionLabel)) {
            course.sections.push(sectionLabel);
          }
        }
        const assignedCourses = Array.from(courseMap.values())
          .sort((a, b) => a.courseCode.localeCompare(b.courseCode));

        if (!cancelled) {
          setKpis({ courses, sections, today: todayCount, week: weekTotal,
                    termLabel, assignedCourses });
        }
      } catch {
        // Network error — KPIs stay null and show "—"
      }
    })();

    return () => { cancelled = true; };
  }, [authChecked]);

  if (!authChecked) return null;

  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "long", month: "long", day: "numeric",
  });

  return (
    <div className="space-y-6 text-gray-700">

      {/* ── Welcome header ─────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl
                      border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-purple-50 rounded-xl text-purple-600">
            <Users size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">
              Welcome back, {userName}
            </h2>
            <p className="text-[12px] text-gray-400 font-medium mt-0.5">
              {todayLabel}
            </p>
          </div>
        </div>
        <Link
          href="/timetable"
          className="hidden sm:flex items-center gap-1.5 text-[12px] font-semibold
                     text-[#3B96FF] hover:underline"
        >
          View Timetable <ArrowRight size={13} />
        </Link>
      </div>

      {/* ── KPI strip ─────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <KpiCard
          label="Assigned Courses"
          value={kpis?.courses ?? null}
          subLabel={kpis ? kpis.termLabel : undefined}
          icon={BookOpen}
          iconBg="bg-purple-50"
          iconColor="text-purple-600"
        />
        <KpiCard
          label="Sections"
          value={kpis?.sections ?? null}
          subLabel={kpis ? kpis.termLabel : undefined}
          icon={LayoutGrid}
          iconBg="bg-[#EEF5FF]"
          iconColor="text-[#3B96FF]"
        />
        <KpiCard
          label="Today's Classes"
          value={kpis?.today ?? null}
          icon={Calendar}
          iconBg="bg-amber-50"
          iconColor="text-amber-600"
        />
        <KpiCard
          label="This Week"
          value={kpis?.week ?? null}
          subLabel={kpis ? "scheduled slots" : undefined}
          icon={CalendarDays}
          iconBg="bg-emerald-50"
          iconColor="text-emerald-600"
        />
      </div>

      {/* ── Assigned Courses + Quick Actions ───────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <SectionCard
          title="Assigned Courses"
          icon={BookOpen}
          iconBg="bg-purple-50"
          iconColor="text-purple-600"
        >
          {kpis && kpis.assignedCourses.length > 0 ? (
            <div className="divide-y divide-gray-50">
              {kpis.assignedCourses.map((course) => (
                <div key={course.courseId} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-gray-800 truncate">
                        {course.courseName}
                      </p>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        {course.courseCode}
                      </p>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wide
                                     px-2 py-0.5 rounded-full shrink-0 mt-0.5
                                     bg-purple-50 text-purple-600">
                      {course.courseType}
                    </span>
                  </div>
                  {course.sections.length > 0 && (
                    <p className="text-[11px] text-gray-400 mt-1.5">
                      {course.sections.join(" · ")}
                    </p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={BookOpen}
              title="No courses assigned"
              description="Your assigned courses will appear here once a timetable is published."
            />
          )}
        </SectionCard>

        <SectionCard
          title="Quick Actions"
          icon={Zap}
          iconBg="bg-emerald-50"
          iconColor="text-emerald-600"
        >
          <div className="grid grid-cols-2 gap-2">
            {QUICK_ACTIONS.map((a) => {
              const Icon = a.icon;
              return (
                <Link
                  key={a.href}
                  href={a.href}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl border
                             border-gray-100 hover:border-[#3B96FF]/20
                             hover:bg-[#F8FAFF] transition-all group"
                >
                  <div className={`w-8 h-8 rounded-lg flex items-center
                                   justify-center shrink-0 ${a.bg}
                                   group-hover:scale-105 transition-transform`}>
                    <Icon size={14} className={a.color} />
                  </div>
                  <span className="text-[12px] font-semibold text-gray-700
                                   group-hover:text-[#3B96FF] transition-colors
                                   truncate">
                    {a.label}
                  </span>
                </Link>
              );
            })}
          </div>
        </SectionCard>
      </div>

      {/* ── Announcements ──────────────────────────────────────────────────── */}
      <SectionCard
        title="Announcements"
        icon={AlertCircle}
        iconBg="bg-gray-100"
        iconColor="text-gray-500"
      >
        <EmptyState
          icon={AlertCircle}
          title="No announcements"
          description="System-wide announcements from your administrator will appear here."
        />
      </SectionCard>

    </div>
  );
}