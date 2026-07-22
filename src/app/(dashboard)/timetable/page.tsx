"use client";

/**
 * src/app/(dashboard)/timetable/page.tsx
 *
 * Consumer Timetable — shared page for FACULTY and STUDENT users.
 * Middleware enforces access: only FACULTY and STUDENT may reach /timetable.
 *
 * FACULTY flow:
 *   1. Reads role + name from localStorage (set by DashboardLayout).
 *   2. Calls /api/faculty/me to resolve facultyId.
 *   3. Term selector populated from /api/published-timetables.
 *   4. Fetches /api/timetable/[termId]/by-faculty/[facultyId].
 *   5. Renders TimetableGrid (view-only, no edit props passed).
 *
 * STUDENT flow:
 *   1. Reads role + name from localStorage (set by DashboardLayout).
 *   2. Term selector populated from /api/published-timetables.
 *   3. Section selector populated from /api/timetable/[termId]/sections.
 *      The schema has no Student -> Section relationship, so the student
 *      selects the section they are enrolled in manually.
 *   4. Fetches /api/timetable/[termId]/by-section/[sectionId].
 *   5. Renders TimetableGrid (view-only).
 */

import React, { useEffect, useState, useCallback } from "react";
import { useRouter }   from "next/navigation";
import {
  Calendar, AlertCircle, Loader2, LayoutGrid, ChevronDown, Download,
} from "lucide-react";
import { apiFetch }     from "@/lib/apiFetch";
import { getHomeRoute } from "@/lib/auth/homeRoutes";
import TimetableGrid    from "@/components/timetable-result/TimetableGrid";
import type { TimetableEntry } from "@/components/timetable-result/TimetableFilters";

// ── Types ─────────────────────────────────────────────────────────────────────

interface PublishedTerm {
  termId:    number;
  termLabel: string;
}

interface SectionOption {
  sectionId:      number;
  label:          string;
  departmentId:   number;
  departmentName: string;
}

interface DepartmentOption {
  departmentId:   number;
  departmentName: string;
}

interface TimetableData {
  term:    { termId: number; label: string };
  entries: TimetableEntry[];
  count:   number;
}

// ── Small reusable select ─────────────────────────────────────────────────────

function SelectField({
  label,
  value,
  onChange,
  disabled,
  children,
}: {
  label:     string;
  value:     string;
  onChange:  (v: string) => void;
  disabled?: boolean;
  children:  React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wide mb-1.5">
        {label}
      </label>
      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="w-full pl-3 pr-8 py-2 text-[13px] border border-gray-200 rounded-xl
                     bg-white text-gray-700 appearance-none
                     focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30 focus:border-[#3B96FF]
                     disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {children}
        </select>
        <ChevronDown
          size={14}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
        />
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function TimetablePage() {
  const router = useRouter();

  // ── Auth — matches faculty_dashboard_page.tsx / student_dashboard_page.tsx ─
  const [authChecked, setAuthChecked] = useState(false);
  const [role,        setRole]        = useState<string>("");
  const [userName,    setUserName]    = useState<string>("");

  useEffect(() => {
    const stored = localStorage.getItem("role")?.toUpperCase() ?? "";
    if (stored !== "FACULTY" && stored !== "STUDENT") {
      router.replace(getHomeRoute(stored));
      return;
    }
    setRole(stored);
    const name = localStorage.getItem("name") ?? "";
    if (name) setUserName(name.split(" ")[0]);
    setAuthChecked(true);
  }, [router]);

  // ── Published terms ───────────────────────────────────────────────────────
  const [terms,          setTerms]          = useState<PublishedTerm[]>([]);
  const [termsError,     setTermsError]     = useState<string | null>(null);
  const [selectedTermId, setSelectedTermId] = useState<string>("");

  useEffect(() => {
    if (!authChecked) return;
    let cancelled = false;

    apiFetch("/api/published-timetables")
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        if (!json.success || !Array.isArray(json.data)) {
          setTermsError("Could not load published terms.");
          return;
        }
        const list: PublishedTerm[] = json.data.map(
          (r: { termId: number; termLabel: string }) => ({
            termId:    r.termId,
            termLabel: r.termLabel,
          }),
        );
        setTerms(list);
        if (list.length > 0) setSelectedTermId(String(list[0].termId));
      })
      .catch(() => {
        if (!cancelled) setTermsError("Network error loading terms.");
      });

    return () => { cancelled = true; };
  }, [authChecked]);

  // ── FACULTY: resolve facultyId via /api/faculty/me ────────────────────────
  const [facultyId,    setFacultyId]    = useState<number | null>(null);
  const [facultyError, setFacultyError] = useState<string | null>(null);

  useEffect(() => {
    if (!authChecked || role !== "FACULTY") return;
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
  }, [authChecked, role]);

  // ── STUDENT: section list, resets on term change ──────────────────────────
  const [sections,            setSections]            = useState<SectionOption[]>([]);
  const [sectionsLoading,     setSectionsLoading]     = useState(false);
  const [departments,         setDepartments]         = useState<DepartmentOption[]>([]);
  const [selectedDeptId,      setSelectedDeptId]      = useState<string>("");
  const [selectedSectionId,   setSelectedSectionId]   = useState<string>("");

  useEffect(() => {
    if (!authChecked || role !== "STUDENT" || !selectedTermId) return;
    let cancelled = false;

    setSections([]);
    setDepartments([]);
    setSelectedDeptId("");
    setSelectedSectionId("");
    setData(null);
    setError(null);
    setSectionsLoading(true);

    apiFetch(`/api/timetable/${selectedTermId}/sections`)
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        setSectionsLoading(false);
        if (json.success && Array.isArray(json.data?.sections)) {
          const allSections: SectionOption[] = json.data.sections;
          setSections(allSections);
          // Derive unique departments from the sections list
          const seen = new Map<number, string>();
          allSections.forEach((s) => {
            if (!seen.has(s.departmentId)) seen.set(s.departmentId, s.departmentName);
          });
          const depts: DepartmentOption[] = Array.from(seen.entries())
            .map(([departmentId, departmentName]) => ({ departmentId, departmentName }))
            .sort((a, b) => a.departmentName.localeCompare(b.departmentName));
          setDepartments(depts);
        }
      })
      .catch(() => {
        if (!cancelled) setSectionsLoading(false);
      });

    return () => { cancelled = true; };
  }, [authChecked, role, selectedTermId]);

  // ── Timetable data ────────────────────────────────────────────────────────
  const [data,    setData]    = useState<TimetableData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  const fetchTimetable = useCallback(async () => {
    if (!selectedTermId) return;

    if (role === "FACULTY") {
      if (!facultyId) return;
      setLoading(true);
      setError(null);
      setData(null);
      try {
        const res  = await apiFetch(
          `/api/timetable/${selectedTermId}/by-faculty/${facultyId}`,
        );
        const json = await res.json();
        if (!json.success) {
          setError(json.message ?? "Failed to load timetable.");
        } else {
          setData(json.data);
        }
      } catch {
        setError("Network error loading timetable.");
      } finally {
        setLoading(false);
      }
      return;
    }

    if (role === "STUDENT") {
      if (!selectedSectionId) return;
      setLoading(true);
      setError(null);
      setData(null);
      try {
        const res  = await apiFetch(
          `/api/timetable/${selectedTermId}/by-section/${selectedSectionId}`,
        );
        const json = await res.json();
        if (!json.success) {
          setError(json.message ?? "Failed to load timetable.");
        } else {
          setData(json.data);
        }
      } catch {
        setError("Network error loading timetable.");
      } finally {
        setLoading(false);
      }
    }
  }, [role, selectedTermId, facultyId, selectedSectionId]);

  useEffect(() => {
    void fetchTimetable();
  }, [fetchTimetable]);

  // ── Render ────────────────────────────────────────────────────────────────

  if (!authChecked) return null;

  if (role === "FACULTY" && facultyError) {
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

  const isFaculty = role === "FACULTY";
  const isStudent = role === "STUDENT";

  return (
    <div className="space-y-5">

      {/* Page header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#EEF5FF] flex items-center justify-center">
            <Calendar size={18} className="text-[#3B96FF]" />
          </div>
          <div>
            <h1 className="text-[18px] font-bold text-gray-950">My Timetable</h1>
            <p className="text-[12px] text-gray-400 mt-0.5">
              {isFaculty
                ? `Welcome${userName ? `, ${userName}` : ""}. Your scheduled classes for the selected term.`
                : `Welcome${userName ? `, ${userName}` : ""}. Your section's timetable for the selected term.`}
            </p>
          </div>
        </div>

        {/* Export — reconnects the existing /api/export/timetable/[termId]/[format]
            endpoint (ADMIN + FACULTY, already implemented and authorized, with
            server-side self-restriction to the caller's own entries). FACULTY
            only: the backend does not authorize STUDENT for this route (middleware
            routeAccess is ['ADMIN', 'FACULTY']), so no link is rendered for
            STUDENT — showing one would just produce a 403 on click. */}
        {isFaculty && selectedTermId && data && data.count > 0 && (
          <div className="flex items-center gap-1.5 shrink-0">
            {(["csv", "excel", "pdf"] as const).map((fmt) => (
              <a
                key={fmt}
                href={`/api/export/timetable/${selectedTermId}/${fmt}`}
                download
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200
                           text-[11px] font-semibold text-gray-500 hover:text-[#3B96FF]
                           hover:border-[#3B96FF]/30 transition-all no-underline"
              >
                <Download size={12} />
                {fmt.toUpperCase()}
              </a>
            ))}
          </div>
        )}
      </div>

      {/* Selectors */}
      <div className="bg-white rounded-2xl border border-gray-100
                      shadow-[0_4px_24px_rgba(0,0,0,0.01)] p-5">
        <div className={`grid gap-4 ${isStudent ? "sm:grid-cols-3" : "max-w-sm"}`}>

          <SelectField
            label="Academic Term"
            value={selectedTermId}
            onChange={(v) => {
              setSelectedTermId(v);
              setData(null);
              setError(null);
            }}
            disabled={terms.length === 0}
          >
            {terms.length === 0 ? (
              <option value="">
                {termsError ?? "No published timetables"}
              </option>
            ) : (
              terms.map((t) => (
                <option key={t.termId} value={String(t.termId)}>
                  {t.termLabel}
                </option>
              ))
            )}
          </SelectField>

          {isStudent && (
            <SelectField
              label="Department"
              value={selectedDeptId}
              onChange={(v) => {
                setSelectedDeptId(v);
                setSelectedSectionId("");
                setData(null);
                setError(null);
              }}
              disabled={!selectedTermId || sectionsLoading || departments.length === 0}
            >
              {!selectedTermId ? (
                <option value="">Select a term first</option>
              ) : sectionsLoading ? (
                <option value="">Loading…</option>
              ) : departments.length === 0 ? (
                <option value="">No departments available</option>
              ) : (
                <>
                  <option value="">Select department</option>
                  {departments.map((d) => (
                    <option key={d.departmentId} value={String(d.departmentId)}>
                      {d.departmentName}
                    </option>
                  ))}
                </>
              )}
            </SelectField>
          )}

          {isStudent && (() => {
            const filteredSections = selectedDeptId
              ? sections.filter((s) => String(s.departmentId) === selectedDeptId)
              : [];
            return (
              <SelectField
                label="My Section"
                value={selectedSectionId}
                onChange={(v) => {
                  setSelectedSectionId(v);
                  setData(null);
                  setError(null);
                }}
                disabled={!selectedDeptId || sectionsLoading || filteredSections.length === 0}
              >
                {!selectedTermId ? (
                  <option value="">Select a term first</option>
                ) : !selectedDeptId ? (
                  <option value="">Select a department first</option>
                ) : sectionsLoading ? (
                  <option value="">Loading sections…</option>
                ) : filteredSections.length === 0 ? (
                  <option value="">No sections in this department</option>
                ) : (
                  <>
                    <option value="">Select your section</option>
                    {filteredSections.map((s) => (
                      <option key={s.sectionId} value={String(s.sectionId)}>
                        {s.label}
                      </option>
                    ))}
                  </>
                )}
              </SelectField>
            );
          })()}
        </div>
      </div>

      {/* Timetable panel */}
      <div className="bg-white rounded-2xl border border-gray-100
                      shadow-[0_4px_24px_rgba(0,0,0,0.01)] p-5">

        {loading && (
          <div className="flex items-center justify-center h-40 text-gray-400">
            <Loader2 size={18} className="animate-spin mr-2" />
            <span className="text-[13px]">Loading timetable…</span>
          </div>
        )}

        {!loading && error && (
          <div className="flex items-start gap-2 p-3.5 rounded-xl bg-red-50 border border-red-100">
            <AlertCircle size={14} className="text-red-500 shrink-0 mt-0.5" />
            <span className="text-[12px] text-red-600">{error}</span>
          </div>
        )}

        {!loading && !error && !data && (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-12 h-12 rounded-2xl bg-gray-50 border border-gray-100
                            flex items-center justify-center mb-3">
              <LayoutGrid size={22} className="text-gray-300" />
            </div>
            <p className="text-[13px] font-semibold text-gray-400">
              {!selectedTermId
                ? "Select an academic term to view your timetable"
                : isStudent && !selectedDeptId
                ? "Select your department to view your timetable"
                : isStudent && !selectedSectionId
                ? "Select your section to view your timetable"
                : isFaculty && !facultyId
                ? "Resolving your faculty profile…"
                : "Loading…"}
            </p>
          </div>
        )}

        {!loading && !error && data && (
          <>
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-[13px] font-bold text-gray-800">{data.term.label}</p>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  {data.count} {data.count === 1 ? "entry" : "entries"}
                </p>
              </div>
            </div>

            {data.entries.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <div className="w-12 h-12 rounded-2xl bg-gray-50 border border-gray-100
                                flex items-center justify-center mb-3">
                  <Calendar size={22} className="text-gray-300" />
                </div>
                <p className="text-[13px] font-semibold text-gray-400">
                  No timetable entries for this term
                </p>
                <p className="text-[11px] text-gray-300 mt-1">
                  {isFaculty
                    ? "You have no scheduled classes in the published timetable for this term."
                    : "No classes have been published for this section in this term."}
                </p>
              </div>
            ) : (
              <TimetableGrid entries={data.entries} />
            )}
          </>
        )}
      </div>
    </div>
  );
}