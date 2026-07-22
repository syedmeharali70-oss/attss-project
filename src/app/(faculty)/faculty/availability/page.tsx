"use client";

/**
 * src/app/(faculty)/faculty/availability/page.tsx
 *
 * Faculty Availability — read-only view of the authenticated faculty
 * member's configured availability slots.
 *
 * Per SRS: faculty role is view-only. Availability data is entered by
 * the administrator via /faculty-availability. This page lets faculty
 * see what the admin has configured for them.
 *
 * Data flow:
 *   1. GET /api/faculty/me          → resolves userId → facultyId
 *   2. GET /api/faculty-availability?facultyId=X → availability records
 *
 * Auth pattern: matches faculty_dashboard_page.tsx exactly.
 * RBAC: FACULTY + ADMIN. Middleware is the primary enforcer.
 */

import React, { useEffect, useState } from "react";
import { useRouter }    from "next/navigation";
import {
  CalendarCheck, AlertCircle, Loader2, CheckCircle2, Clock, XCircle,
} from "lucide-react";
import { apiFetch }     from "@/lib/apiFetch";
import { getHomeRoute } from "@/lib/auth/homeRoutes";

// ── Types ─────────────────────────────────────────────────────────────────────

type AvailabilityType = "preferred" | "available" | "unavailable";

interface AvailabilityRecord {
  slotId:           number;
  availabilityType: AvailabilityType;
  timeSlot: {
    slotId:       number;
    dayOfWeek:    string;
    slotLabel:    string;
    startTime:    string;
    endTime:      string;
    durationMins: number;
  };
}

// ── Constants ─────────────────────────────────────────────────────────────────

const DAY_ORDER: Record<string, number> = {
  Monday: 0, Tuesday: 1, Wednesday: 2,
  Thursday: 3, Friday: 4, Saturday: 5,
};

const TYPE_CONFIG: Record<AvailabilityType, {
  label: string;
  icon:  React.ElementType;
  bg:    string;
  text:  string;
  dot:   string;
}> = {
  preferred:   { label: "Preferred",   icon: CheckCircle2, bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  available:   { label: "Available",   icon: Clock,        bg: "bg-blue-50",    text: "text-blue-700",    dot: "bg-blue-400"    },
  unavailable: { label: "Unavailable", icon: XCircle,      bg: "bg-red-50",     text: "text-red-600",     dot: "bg-red-400"     },
};

// ── Sub-components ────────────────────────────────────────────────────────────

function SlotBadge({ type }: { type: AvailabilityType }) {
  const cfg  = TYPE_CONFIG[type];
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full
                      text-[11px] font-semibold ${cfg.bg} ${cfg.text}`}>
      <Icon size={11} />
      {cfg.label}
    </span>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function FacultyAvailabilityPage() {
  const router = useRouter();

  // ── Auth — matches faculty_dashboard_page.tsx ─────────────────────────────
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    const role = localStorage.getItem("role")?.toUpperCase();
    if (role !== "FACULTY" && role !== "ADMIN") {
      router.replace(getHomeRoute(role));
      return;
    }
    setAuthChecked(true);
  }, [router]);

  // ── Step 1: resolve facultyId ─────────────────────────────────────────────
  const [facultyId,    setFacultyId]    = useState<number | null>(null);
  const [facultyError, setFacultyError] = useState<string | null>(null);

  useEffect(() => {
    if (!authChecked) return;
    let cancelled = false;

    apiFetch("/api/faculty/me")
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        if (!json.success || typeof json.data?.facultyId !== "number") {
          setFacultyError(
            "Could not resolve your faculty profile. Contact an administrator.",
          );
          return;
        }
        setFacultyId(json.data.facultyId);
      })
      .catch(() => {
        if (!cancelled) setFacultyError("Network error resolving faculty profile.");
      });

    return () => { cancelled = true; };
  }, [authChecked]);

  // ── Step 2: fetch availability records ───────────────────────────────────
  const [records, setRecords] = useState<AvailabilityRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  useEffect(() => {
    if (!facultyId) return;
    let cancelled = false;

    setLoading(true);
    setError(null);

    apiFetch(`/api/faculty-availability?facultyId=${facultyId}`)
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        setLoading(false);
        if (!json.success || !Array.isArray(json.data)) {
          setError(json.message ?? "Failed to load availability.");
          return;
        }
        setRecords(json.data);
      })
      .catch(() => {
        if (!cancelled) {
          setLoading(false);
          setError("Network error loading availability.");
        }
      });

    return () => { cancelled = true; };
  }, [facultyId]);

  // ── Group by day ──────────────────────────────────────────────────────────
  const byDay = records.reduce<Record<string, AvailabilityRecord[]>>((acc, r) => {
    const day = r.timeSlot.dayOfWeek;
    if (!acc[day]) acc[day] = [];
    acc[day].push(r);
    return acc;
  }, {});

  const sortedDays = Object.keys(byDay).sort(
    (a, b) => (DAY_ORDER[a] ?? 9) - (DAY_ORDER[b] ?? 9),
  );

  // ── Summary counts ────────────────────────────────────────────────────────
  const counts = records.reduce<Record<AvailabilityType, number>>(
    (acc, r) => { acc[r.availabilityType]++; return acc; },
    { preferred: 0, available: 0, unavailable: 0 },
  );

  // ── Render ────────────────────────────────────────────────────────────────

  if (!authChecked) return null;

  if (facultyError) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] text-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-red-50 flex items-center justify-center">
          <AlertCircle size={22} className="text-red-400" />
        </div>
        <p className="text-[14px] font-bold text-gray-700">Profile Error</p>
        <p className="text-[12px] text-gray-400 max-w-[320px]">{facultyError}</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">

      {/* Page header */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-amber-50 flex items-center justify-center">
          <CalendarCheck size={18} className="text-amber-600" />
        </div>
        <div>
          <h1 className="text-[18px] font-bold text-gray-950">My Availability</h1>
          <p className="text-[12px] text-gray-400 mt-0.5">
            Your scheduled availability as configured by the administrator
          </p>
        </div>
      </div>

      {/* Loading */}
      {(loading || (!facultyId && !facultyError)) && (
        <div className="flex items-center justify-center h-40 text-gray-400">
          <Loader2 size={18} className="animate-spin mr-2" />
          <span className="text-[13px]">Loading availability…</span>
        </div>
      )}

      {/* Error */}
      {!loading && error && (
        <div className="flex items-start gap-2 p-3.5 rounded-xl bg-red-50 border border-red-100">
          <AlertCircle size={14} className="text-red-500 shrink-0 mt-0.5" />
          <span className="text-[12px] text-red-600">{error}</span>
        </div>
      )}

      {/* Content */}
      {!loading && !error && facultyId && (
        <>
          {/* Summary strip */}
          {records.length > 0 && (
            <div className="grid grid-cols-3 gap-3">
              {(["preferred", "available", "unavailable"] as AvailabilityType[]).map((type) => {
                const cfg  = TYPE_CONFIG[type];
                const Icon = cfg.icon;
                return (
                  <div key={type}
                    className="bg-white rounded-xl border border-gray-100
                               shadow-[0_2px_8px_rgba(0,0,0,0.02)] p-4 flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${cfg.bg}`}>
                      <Icon size={15} className={cfg.text} />
                    </div>
                    <div>
                      <p className="text-[18px] font-bold text-gray-950 leading-none">
                        {counts[type]}
                      </p>
                      <p className="text-[10px] font-semibold text-gray-400 mt-0.5 uppercase tracking-wide">
                        {cfg.label}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Empty state */}
          {records.length === 0 && (
            <div className="bg-white rounded-2xl border border-gray-100
                            shadow-[0_4px_24px_rgba(0,0,0,0.01)] p-10
                            flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-2xl bg-gray-50 border border-gray-100
                              flex items-center justify-center mb-3">
                <CalendarCheck size={22} className="text-gray-300" />
              </div>
              <p className="text-[13px] font-semibold text-gray-400">
                No availability configured
              </p>
              <p className="text-[11px] text-gray-300 mt-1 max-w-[280px]">
                Your administrator has not yet configured your availability slots.
                Contact your admin to set up your timetable preferences.
              </p>
            </div>
          )}

          {/* Day-grouped slots */}
          {sortedDays.length > 0 && (
            <div className="space-y-4">
              {sortedDays.map((day) => (
                <div key={day}
                  className="bg-white rounded-2xl border border-gray-100
                             shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
                  {/* Day header */}
                  <div className="px-5 py-3 border-b border-gray-50 flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-amber-400" />
                    <h2 className="text-[13px] font-bold text-gray-800">{day}</h2>
                    <span className="text-[11px] text-gray-400 ml-auto">
                      {byDay[day].length} {byDay[day].length === 1 ? "slot" : "slots"}
                    </span>
                  </div>

                  {/* Slots */}
                  <div className="divide-y divide-gray-50">
                    {byDay[day].map((r) => (
                        <div key={r.slotId}
                          className="flex items-center justify-between px-5 py-3">
                          <div>
                            <p className="text-[13px] font-semibold text-gray-800">
                              {r.timeSlot.slotLabel}
                            </p>
                          </div>
                          <SlotBadge type={r.availabilityType} />
                        </div>
                      ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}