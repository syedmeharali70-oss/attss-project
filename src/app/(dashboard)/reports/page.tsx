"use client";

/**
 * src/app/(dashboard)/reports/page.tsx
 *
 * Reports — Faculty Workload and Room Utilisation reports.
 *
 * Data flow (no new API endpoints):
 *   1. GET /api/published-timetables  → term list (termId, termLabel, sessionId)
 *   2. Admin selects a term
 *   3. GET /api/timetable-entries?sessionId=X → all entries for that session
 *   4. Client-side aggregation produces both reports from the same payload
 *
 * Faculty Workload:
 *   Per faculty: total slots, total hours, unique courses, unique sections
 *
 * Room Utilisation:
 *   Per room: building, type, slots used, hours used, unique courses
 *
 * Auth: ADMIN only. Middleware is the primary enforcer.
 */

import React, { useEffect, useState, useCallback } from "react";
import { useRouter }    from "next/navigation";
import {
  FileBarChart, AlertCircle, Loader2, ChevronDown,
  Users, Building, BookOpen, Clock, Hash,
} from "lucide-react";
import { apiFetch }     from "@/lib/apiFetch";
import { getHomeRoute } from "@/lib/auth/homeRoutes";

// ── Types ─────────────────────────────────────────────────────────────────────

interface PublishedTerm {
  termId:    number;
  termLabel: string;
  sessionId: number;
}

interface TimetableEntry {
  facultyId:       number;
  facultyFullName: string;
  courseId:        number;
  courseCode:      string;
  courseName:      string;
  sectionId:       number;
  roomId:          number;
  roomNumber:      string;
  roomType:        string;
  buildingCode:    string;
  buildingName:    string;
  dayOfWeek:       string;
  durationMins:    number;
}

interface FacultyRow {
  facultyId:   number;
  name:        string;
  slots:       number;
  hours:       number;
  courses:     number;
  sections:    number;
  courseNames: string[];
}

interface RoomRow {
  roomId:      number;
  roomNumber:  string;
  buildingCode: string;
  buildingName: string;
  roomType:    string;
  slots:       number;
  hours:       number;
  courses:     number;
  courseNames: string[];
}

const DAY_ORDER = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmt(hours: number) {
  return hours % 1 === 0 ? `${hours}h` : `${hours.toFixed(1)}h`;
}

function SectionCard({ title, icon: Icon, iconBg, iconColor, children }: {
  title:     string;
  icon:      React.ElementType;
  iconBg:    string;
  iconColor: string;
  children:  React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100
                    shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
      <div className="flex items-center gap-2.5 px-5 py-4 border-b border-gray-50">
        <div className={`p-1.5 rounded-lg ${iconBg}`}>
          <Icon size={15} className={iconColor} />
        </div>
        <h2 className="text-[13px] font-bold text-gray-800">{title}</h2>
      </div>
      {children}
    </div>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="text-left px-4 py-3 text-[10px] font-bold
                   text-gray-400 uppercase tracking-wide whitespace-nowrap">
      {children}
    </th>
  );
}

function Td({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <td className={`px-4 py-3 ${className}`}>{children}</td>
  );
}

// ── Aggregation ───────────────────────────────────────────────────────────────

function buildFacultyRows(entries: TimetableEntry[]): FacultyRow[] {
  const map = new Map<number, {
    name: string; slots: number; mins: number;
    courseIds: Set<number>; sectionIds: Set<number>; courseNames: Set<string>;
  }>();

  for (const e of entries) {
    if (!map.has(e.facultyId)) {
      map.set(e.facultyId, {
        name: e.facultyFullName, slots: 0, mins: 0,
        courseIds: new Set(), sectionIds: new Set(), courseNames: new Set(),
      });
    }
    const r = map.get(e.facultyId)!;
    r.slots++;
    r.mins += e.durationMins;
    r.courseIds.add(e.courseId);
    r.sectionIds.add(e.sectionId);
    r.courseNames.add(`${e.courseCode} — ${e.courseName}`);
  }

  return Array.from(map.entries())
    .map(([facultyId, r]) => ({
      facultyId,
      name:        r.name,
      slots:       r.slots,
      hours:       Math.round((r.mins / 60) * 10) / 10,
      courses:     r.courseIds.size,
      sections:    r.sectionIds.size,
      courseNames: Array.from(r.courseNames).sort(),
    }))
    .sort((a, b) => b.slots - a.slots);
}

function buildRoomRows(entries: TimetableEntry[]): RoomRow[] {
  const map = new Map<number, {
    roomNumber: string; buildingCode: string; buildingName: string; roomType: string;
    slots: number; mins: number; courseIds: Set<number>; courseNames: Set<string>;
  }>();

  for (const e of entries) {
    if (!map.has(e.roomId)) {
      map.set(e.roomId, {
        roomNumber: e.roomNumber, buildingCode: e.buildingCode,
        buildingName: e.buildingName, roomType: e.roomType,
        slots: 0, mins: 0, courseIds: new Set(), courseNames: new Set(),
      });
    }
    const r = map.get(e.roomId)!;
    r.slots++;
    r.mins += e.durationMins;
    r.courseIds.add(e.courseId);
    r.courseNames.add(`${e.courseCode}`);
  }

  return Array.from(map.entries())
    .map(([roomId, r]) => ({
      roomId,
      roomNumber:   r.roomNumber,
      buildingCode: r.buildingCode,
      buildingName: r.buildingName,
      roomType:     r.roomType,
      slots:        r.slots,
      hours:        Math.round((r.mins / 60) * 10) / 10,
      courses:      r.courseIds.size,
      courseNames:  Array.from(r.courseNames).sort(),
    }))
    .sort((a, b) => b.slots - a.slots);
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function ReportsPage() {
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);

  // ── Auth ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    const role = localStorage.getItem("role")?.toUpperCase();
    if (role !== "ADMIN") { router.replace(getHomeRoute(role)); return; }
    setAuthChecked(true);
  }, [router]);

  // ── Terms ─────────────────────────────────────────────────────────────────
  const [terms,       setTerms]       = useState<PublishedTerm[]>([]);
  const [termsError,  setTermsError]  = useState<string | null>(null);
  const [selectedTerm, setSelectedTerm] = useState<PublishedTerm | null>(null);

  useEffect(() => {
    if (!authChecked) return;
    let cancelled = false;
    apiFetch("/api/published-timetables")
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        if (!json.success || !Array.isArray(json.data)) {
          setTermsError("Could not load published terms.");
          return;
        }
        const list: PublishedTerm[] = json.data.map((t: {
          termId: number; termLabel: string; sessionId: number;
        }) => ({ termId: t.termId, termLabel: t.termLabel, sessionId: t.sessionId }));
        setTerms(list);
        if (list.length > 0) setSelectedTerm(list[0]);
      })
      .catch(() => { if (!cancelled) setTermsError("Network error loading terms."); });
    return () => { cancelled = true; };
  }, [authChecked]);

  // ── Entries ───────────────────────────────────────────────────────────────
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  const fetchEntries = useCallback(async (sessionId: number) => {
    setLoading(true);
    setError(null);
    setEntries([]);
    try {
      const res  = await apiFetch(`/api/timetable-entries?sessionId=${sessionId}`);
      const json = await res.json();
      if (!json.success) {
        setError(json.message ?? "Failed to load timetable data.");
      } else {
        setEntries(json.data?.entries ?? []);
      }
    } catch {
      setError("Network error loading timetable data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedTerm) void fetchEntries(selectedTerm.sessionId);
  }, [selectedTerm, fetchEntries]);

  // ── Derived reports ───────────────────────────────────────────────────────
  const facultyRows = entries.length > 0 ? buildFacultyRows(entries) : [];
  const roomRows    = entries.length > 0 ? buildRoomRows(entries)    : [];

  if (!authChecked) return null;

  return (
    <div className="space-y-5">

      {/* Page header */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-[#EEF5FF] flex items-center justify-center">
          <FileBarChart size={18} className="text-[#3B96FF]" />
        </div>
        <div>
          <h1 className="text-[18px] font-bold text-gray-950">Reports</h1>
          <p className="text-[12px] text-gray-400 mt-0.5">
            Faculty workload and room utilisation for the selected term
          </p>
        </div>
      </div>

      {/* Term selector */}
      <div className="bg-white rounded-2xl border border-gray-100
                      shadow-[0_4px_24px_rgba(0,0,0,0.01)] p-4">
        <div className="max-w-xs">
          <label className="block text-[10px] font-bold text-gray-400
                            uppercase tracking-wide mb-1.5">
            Academic Term
          </label>
          <div className="relative">
            <select
              value={selectedTerm?.termId ?? ""}
              onChange={(e) => {
                const t = terms.find((t) => String(t.termId) === e.target.value);
                if (t) setSelectedTerm(t);
              }}
              disabled={terms.length === 0}
              className="w-full pl-3 pr-8 py-2 text-[13px] border border-gray-200
                         rounded-xl bg-white text-gray-700 appearance-none
                         focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30
                         focus:border-[#3B96FF] disabled:opacity-50"
            >
              {termsError ? (
                <option>{termsError}</option>
              ) : terms.length === 0 ? (
                <option>No published timetables</option>
              ) : (
                terms.map((t) => (
                  <option key={t.termId} value={t.termId}>{t.termLabel}</option>
                ))
              )}
            </select>
            <ChevronDown size={14}
              className="absolute right-2.5 top-1/2 -translate-y-1/2
                         text-gray-400 pointer-events-none" />
          </div>
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center h-32 text-gray-400">
          <Loader2 size={18} className="animate-spin mr-2" />
          <span className="text-[13px]">Loading report data…</span>
        </div>
      )}

      {/* Error */}
      {!loading && error && (
        <div className="flex items-center gap-2 p-3.5 rounded-xl
                        bg-red-50 border border-red-100">
          <AlertCircle size={14} className="text-red-500 shrink-0" />
          <span className="text-[12px] text-red-600">{error}</span>
        </div>
      )}

      {/* Summary strip */}
      {!loading && !error && entries.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "Total Entries",  value: entries.length,    icon: Hash,    bg: "bg-[#EEF5FF]",    color: "text-[#3B96FF]" },
            { label: "Faculty",        value: facultyRows.length, icon: Users,   bg: "bg-purple-50",    color: "text-purple-600" },
            { label: "Rooms Used",     value: roomRows.length,   icon: Building, bg: "bg-amber-50",     color: "text-amber-600" },
            { label: "Unique Courses", value: new Set(entries.map((e) => e.courseId)).size,
                                                                  icon: BookOpen, bg: "bg-emerald-50",   color: "text-emerald-600" },
          ].map(({ label, value, icon: Icon, bg, color }) => (
            <div key={label}
              className="bg-white rounded-xl border border-gray-100
                         shadow-[0_2px_8px_rgba(0,0,0,0.02)] p-4
                         flex items-center gap-3">
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${bg}`}>
                <Icon size={15} className={color} />
              </div>
              <div>
                <p className="text-[18px] font-bold text-gray-950 leading-none">{value}</p>
                <p className="text-[10px] font-semibold text-gray-400 mt-0.5 uppercase tracking-wide">
                  {label}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Reports */}
      {!loading && !error && entries.length > 0 && (
        <>
          {/* ── Faculty Workload ──────────────────────────────────────────── */}
          <SectionCard
            title="Faculty Workload"
            icon={Users}
            iconBg="bg-purple-50"
            iconColor="text-purple-600"
          >
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-50">
                    <Th>Faculty</Th>
                    <Th>Slots / Week</Th>
                    <Th>Hours / Week</Th>
                    <Th>Courses</Th>
                    <Th>Sections</Th>
                    <Th>Courses Taught</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {facultyRows.map((f) => (
                    <tr key={f.facultyId}
                      className="hover:bg-gray-50/60 transition-colors">
                      <Td>
                        <p className="text-[13px] font-semibold text-gray-800">
                          {f.name}
                        </p>
                      </Td>
                      <Td>
                        <span className="text-[13px] font-bold text-[#3B96FF]">
                          {f.slots}
                        </span>
                      </Td>
                      <Td>
                        <span className="text-[13px] font-semibold text-gray-700">
                          {fmt(f.hours)}
                        </span>
                      </Td>
                      <Td>
                        <span className="text-[13px] text-gray-700">{f.courses}</span>
                      </Td>
                      <Td>
                        <span className="text-[13px] text-gray-700">{f.sections}</span>
                      </Td>
                      <Td>
                        <p className="text-[11px] text-gray-400 max-w-[280px]">
                          {f.courseNames.join(" · ")}
                        </p>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          {/* ── Room Utilisation ──────────────────────────────────────────── */}
          <SectionCard
            title="Room Utilisation"
            icon={Building}
            iconBg="bg-amber-50"
            iconColor="text-amber-600"
          >
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-50">
                    <Th>Room</Th>
                    <Th>Building</Th>
                    <Th>Type</Th>
                    <Th>Slots Used</Th>
                    <Th>Hours Used</Th>
                    <Th>Courses</Th>
                    <Th>Course Codes</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {roomRows.map((r) => (
                    <tr key={r.roomId}
                      className="hover:bg-gray-50/60 transition-colors">
                      <Td>
                        <p className="text-[13px] font-semibold text-gray-800">
                          {r.roomNumber}
                        </p>
                      </Td>
                      <Td>
                        <p className="text-[12px] text-gray-500">{r.buildingName}</p>
                        <p className="text-[10px] text-gray-400">{r.buildingCode}</p>
                      </Td>
                      <Td>
                        <span className="text-[11px] font-semibold px-2 py-0.5
                                         rounded-full bg-amber-50 text-amber-700
                                         capitalize">
                          {r.roomType.replace(/_/g, " ")}
                        </span>
                      </Td>
                      <Td>
                        <span className="text-[13px] font-bold text-amber-600">
                          {r.slots}
                        </span>
                      </Td>
                      <Td>
                        <span className="text-[13px] font-semibold text-gray-700">
                          {fmt(r.hours)}
                        </span>
                      </Td>
                      <Td>
                        <span className="text-[13px] text-gray-700">{r.courses}</span>
                      </Td>
                      <Td>
                        <p className="text-[11px] text-gray-400 max-w-[200px]">
                          {r.courseNames.join(" · ")}
                        </p>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </>
      )}

      {/* Empty state */}
      {!loading && !error && entries.length === 0 && selectedTerm && (
        <div className="bg-white rounded-2xl border border-gray-100
                        shadow-[0_4px_24px_rgba(0,0,0,0.01)] p-12
                        flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-2xl bg-gray-50 border border-gray-100
                          flex items-center justify-center mb-3">
            <FileBarChart size={22} className="text-gray-300" />
          </div>
          <p className="text-[13px] font-semibold text-gray-400">
            No timetable entries for this term
          </p>
          <p className="text-[11px] text-gray-300 mt-1">
            Generate and publish a timetable for {selectedTerm.termLabel} first.
          </p>
        </div>
      )}

    </div>
  );
}