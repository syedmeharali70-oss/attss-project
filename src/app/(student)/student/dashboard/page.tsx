"use client";

/**
 * src/app/(student)/student/dashboard/page.tsx
 *
 * Student Dashboard — landing page for STUDENT users after login.
 *
 * KPI wiring strategy (O1):
 *   The schema has no Student → Section relationship. KPIs that require
 *   timetable data (enrolled courses, today's classes, this week) cannot
 *   be resolved without the student first selecting their section.
 *
 *   What CAN be wired:
 *     'Current Semester' → label of the most recently published timetable
 *     from GET /api/published-timetables (open to STUDENT role).
 *
 *   The other three KPIs (Enrolled Courses, Today's Classes, This Week)
 *   require section resolution which the schema does not support automatically.
 *   They show "—" and await a future implementation.
 *
 * RBAC: STUDENT + ADMIN allowed. Middleware is the primary enforcer.
 */

import React, { useEffect, useState } from "react";
import Link                           from "next/link";
import { useRouter }                  from "next/navigation";
import {
  Calendar, GraduationCap, Zap,
  AlertCircle, ArrowRight, User,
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

// ── Quick actions (unchanged) ─────────────────────────────────────────────────

const QUICK_ACTIONS = [
  {
    label: "My Timetable",
    href:  "/timetable",
    icon:  Calendar,
    bg:    "bg-[#EEF5FF]",
    color: "text-[#3B96FF]",
  },
  {
    label: "Profile",
    href:  "/student/profile",
    icon:  User,
    bg:    "bg-emerald-50",
    color: "text-emerald-600",
  },
] as const;

// ── Page ──────────────────────────────────────────────────────────────────────

export default function StudentDashboardPage() {
  const router = useRouter();
  const [authChecked,  setAuthChecked]  = useState(false);
  const [userName,     setUserName]     = useState("Student");
  const [currentTerm,  setCurrentTerm]  = useState<string | null>(null);

  // ── Auth — unchanged pattern ───────────────────────────────────────────────
  useEffect(() => {
    const role = localStorage.getItem("role")?.toUpperCase();
    if (role !== "STUDENT" && role !== "ADMIN") {
      router.replace(getHomeRoute(role));
      return;
    }
    const stored = localStorage.getItem("name");
    if (stored) setUserName(stored.split(" ")[0]);
    setAuthChecked(true);
  }, [router]);

  // ── Fetch most recent published term label ────────────────────────────────
  useEffect(() => {
    if (!authChecked) return;
    let cancelled = false;

    apiFetch("/api/published-timetables")
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        if (json.success && Array.isArray(json.data) && json.data.length > 0) {
          setCurrentTerm((json.data[0] as { termLabel: string }).termLabel);
        }
      })
      .catch(() => {
        // Silently leave currentTerm null — KPI shows "—"
      });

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
          <div className="p-3 bg-emerald-50 rounded-xl text-emerald-600">
            <GraduationCap size={22} />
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
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
        <KpiCard
          label="Current Semester"
          value={currentTerm}
          icon={GraduationCap}
          iconBg="bg-emerald-50"
          iconColor="text-emerald-600"
        />
      </div>

      {/* ── Quick Actions ──────────────────────────────────────────────────── */}
      <SectionCard
        title="Quick Actions"
        icon={Zap}
        iconBg="bg-amber-50"
        iconColor="text-amber-600"
      >
        <div className="grid grid-cols-2 gap-2">
          {QUICK_ACTIONS.map((a) => {
            const Icon = a.icon;
            return (
              <Link
                key={a.label}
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
          description="Important updates from your institution will be posted here."
        />
      </SectionCard>

    </div>
  );
}