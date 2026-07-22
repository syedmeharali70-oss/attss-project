"use client";

/**
 * src/app/(dashboard)/timetable-result/[sessionId]/page.tsx
 *
 * Timetable Result View.
 *
 * Layout (top to bottom):
 *   1. SessionSummaryCard  — run stats, violation counts, execution time
 *   2. TimetableFilters    — client-side filter controls (derived from entries)
 *   3. TimetableGrid       — flat filterable entry list with override highlighting
 *   4. ConvergenceChart    — fitness convergence chart
 *
 * Data flow:
 *   - Fetches /api/timetable-entries?sessionId=X  — mandatory
 *   - Fetches /api/timetable-staging?sessionId=X  — optional, non-fatal
 *   - Entries and staging fetched independently; staging failure never blocks the grid
 *   - stagingGenerations state is consumed by the ConvergenceChart component
 *   - All filtering is client-side from the cached entry dataset
 *
 * Filter state is persisted in URL search params so the filtered view survives
 * page reload and can be shared as a link.
 */

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useParams, useRouter, useSearchParams, usePathname } from "next/navigation";
import { ArrowLeft, AlertCircle, CheckCircle2, History, BookmarkPlus, Download } from "lucide-react";

import SessionSummaryCard, { type SessionSummary } from "@/components/timetable-result/SessionSummaryCard";
import TimetableFilters, {
  type FilterState,
  type TimetableEntry,
} from "@/components/timetable-result/TimetableFilters";
import TimetableGrid        from "@/components/timetable-result/TimetableGrid";
import ConvergenceChart     from "@/components/timetable-result/ConvergenceChart";
import PublishConfirmDialog from "@/components/timetable-result/PublishConfirmDialog";
import EditEntryModal,      { type FacultyOption, type RoomOption, type SlotOption }
                           from "@/components/timetable-result/EditEntryModal";
import SwapEntriesModal    from "@/components/timetable-result/SwapEntriesModal";
import SaveVersionModal    from "@/components/timetable-result/SaveVersionModal";
import VersionHistoryPanel from "@/components/timetable-result/VersionHistoryPanel";
import { apiFetch }        from "@/lib/apiFetch";

// ── Types ─────────────────────────────────────────────────────────────────────

interface ApiResponse {
  success: boolean;
  data: {
    session: SessionSummary;
    entries: TimetableEntry[];
    count:   number;
  };
  message?: string;
}

/** Shape of one data point returned by GET /api/timetable-staging */
export interface StagingGeneration {
  generation:  number;
  bestFitness: number | null;
}

// ── Filter helpers ─────────────────────────────────────────────────────────────

function applyFilters(entries: TimetableEntry[], filter: FilterState): TimetableEntry[] {
  return entries.filter((e) => {
    if (filter.dayOfWeek  && e.dayOfWeek       !== filter.dayOfWeek)            return false;
    if (filter.sectionId  && String(e.sectionId) !== filter.sectionId)          return false;
    if (filter.facultyId  && String(e.facultyId) !== filter.facultyId)          return false;
    if (filter.roomId     && String(e.roomId)    !== filter.roomId)             return false;
    if (filter.entryType  && e.entryType         !== filter.entryType)           return false;
    if (filter.isOverride !== "") {
      const want = filter.isOverride === "true";
      if (e.isOverride !== want) return false;
    }
    return true;
  });
}

function filterFromParams(params: URLSearchParams): FilterState {
  return {
    dayOfWeek:  params.get("day")       ?? "",
    sectionId:  params.get("section")   ?? "",
    facultyId:  params.get("faculty")   ?? "",
    roomId:     params.get("room")      ?? "",
    entryType:  params.get("type")      ?? "",
    isOverride: params.get("override")  ?? "",
  };
}

function filterToParams(filter: FilterState): Record<string, string> {
  const out: Record<string, string> = {};
  if (filter.dayOfWeek)  out.day      = filter.dayOfWeek;
  if (filter.sectionId)  out.section  = filter.sectionId;
  if (filter.facultyId)  out.faculty  = filter.facultyId;
  if (filter.roomId)     out.room     = filter.roomId;
  if (filter.entryType)  out.type     = filter.entryType;
  if (filter.isOverride) out.override = filter.isOverride;
  return out;
}

// ── Page component ─────────────────────────────────────────────────────────────

export default function TimetableResultPage() {
  const params       = useParams<{ sessionId: string }>();
  const router       = useRouter();
  const pathname     = usePathname();
  const searchParams = useSearchParams();

  const sessionId = parseInt(params.sessionId, 10);

  // ── Data state ───────────────────────────────────────────────────────────────
  const [session,            setSession]            = useState<SessionSummary | null>(null);
  const [entries,            setEntries]            = useState<TimetableEntry[]>([]);
  const [stagingGenerations, setStagingGenerations] = useState<StagingGeneration[]>([]);
  const [loading,            setLoading]            = useState(true);
  const [fetchError,         setFetchError]         = useState<string | null>(null);

  // ── Publish dialog state ──────────────────────────────────────────────────
  const [publishDialogOpen,  setPublishDialogOpen]  = useState(false);
  const [publishSuccess,     setPublishSuccess]     = useState<string | null>(null);

  // ── Manual edit / swap state ────────────────────────────────────────────────
  const [editTarget,         setEditTarget]         = useState<TimetableEntry | null>(null);
  const [swapEntryA,         setSwapEntryA]         = useState<TimetableEntry | null>(null);
  const [swapEntryB,         setSwapEntryB]         = useState<TimetableEntry | null>(null);
  // Faculty/room/slot option lists — loaded lazily on first edit open
  const [faculties,          setFaculties]          = useState<FacultyOption[]>([]);
  const [rooms,              setRooms]              = useState<RoomOption[]>([]);
  const [slots,              setSlots]              = useState<SlotOption[]>([]);

  // ── Phase 27F: versioning state ──────────────────────────────────────────
  const [activeVersionId,    setActiveVersionId]    = useState<number | null>(null);
  const [activeVersionNum,   setActiveVersionNum]   = useState<number | null>(null);
  const [saveVersionOpen,    setSaveVersionOpen]    = useState(false);
  const [versionHistoryOpen, setVersionHistoryOpen] = useState(false);

  // ── Filter state — initialized from URL params, kept in sync ───────────────
  // Initialised from current URL params. A separate useEffect keeps the React
  // state in sync whenever searchParams changes (browser Back/Forward navigation,
  // pasted URLs, or manual query string edits all update searchParams, which
  // triggers this effect and re-derives the filter from the URL as the source
  // of truth).
  const [filter, setFilter] = useState<FilterState>(() =>
    filterFromParams(searchParams),
  );

  useEffect(() => {
    setFilter(filterFromParams(searchParams));
  }, [searchParams]);

  // ── Fetch both APIs in parallel ───────────────────────────────────────────
  const fetchData = useCallback(async () => {
    if (isNaN(sessionId) || sessionId <= 0) {
      setFetchError("Invalid session ID.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setFetchError(null);

    try {
      // ── Mandatory: timetable entries ─────────────────────────────────────
      const entriesRes  = await apiFetch(`/api/timetable-entries?sessionId=${sessionId}`);
      const entriesData: ApiResponse = await entriesRes.json();

      if (!entriesRes.ok || !entriesData.success) {
        setFetchError(entriesData.message ?? "Failed to load timetable data.");
        return;
      }

      setSession(entriesData.data.session);
      setEntries(entriesData.data.entries);

      // ── Optional: staging / convergence data ────────────────────────────────
      // A staging fetch failure must not prevent the timetable from rendering.
      // The data is observability-only; the ConvergenceChart reads stagingGenerations.
      try {
        const stagingRes  = await apiFetch(`/api/timetable-staging?sessionId=${sessionId}`);
        const stagingData = await stagingRes.json();
        if (stagingRes.ok && stagingData.success && Array.isArray(stagingData.data?.generations)) {
          setStagingGenerations(stagingData.data.generations as StagingGeneration[]);
        }
      } catch {
        // Staging fetch failed — leave stagingGenerations as []. The chart
        // renders its own "no data" placeholder when the array is empty.
      }

    } catch {
      setFetchError("Network error while loading timetable data.");
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Phase 27F: refresh active version badge ──────────────────────────────────
  const refreshActiveVersion = useCallback(async () => {
    if (!session || session.status !== "published") return;
    const termId = session.term.termId;
    try {
      const res  = await apiFetch(`/api/timetable-versions?termId=${termId}`);
      const json = await res.json();
      if (!json.success) return;
      setActiveVersionId(json.data.activeVersionId);
      const active = json.data.versions.find(
        (v: { versionId: number; versionNumber: number }) => v.versionId === json.data.activeVersionId,
      );
      setActiveVersionNum(active?.versionNumber ?? null);
    } catch { /* non-fatal — badge stays empty */ }
  }, [session]);

  useEffect(() => { void refreshActiveVersion(); }, [refreshActiveVersion]);

  // ── Publish success handler ──────────────────────────────────────────────────
  const handlePublishSuccess = useCallback((publishedAt: string) => {
    setPublishDialogOpen(false);
    setPublishSuccess(`Timetable published successfully on ${new Date(publishedAt).toLocaleDateString()}.`);
    // Update session status in-place without a full reload.
    // The session object is the only piece of state that changes after publish.
    setSession((prev) => prev ? { ...prev, status: "published" } : prev);
  }, []);

  // ── Persist filter state to URL params ─────────────────────────────────────
  const handleFilterChange = useCallback((next: FilterState) => {
    setFilter(next);
    const paramMap = filterToParams(next);
    const qs       = new URLSearchParams(paramMap).toString();
    router.replace(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
  }, [router, pathname]);

  // ── Computed values ───────────────────────────────────────────────────────
  // ── Edit/swap handlers ─────────────────────────────────────────────────────

  // Load reference data (faculty, room, slot lists) once on first modal open.
  // These lists are small and stable within a session — no need to refetch.
  const ensureOptions = useCallback(async () => {
    if (
      faculties.length > 0 &&
      rooms.length    > 0 &&
      slots.length    > 0
    ) return;
    try {
      const [fRes, rRes, sRes] = await Promise.all([
        apiFetch("/api/faculty"),
        apiFetch("/api/rooms"),
        apiFetch("/api/time-slots"),
      ]);
      const [fData, rData, sData] = await Promise.all([fRes.json(), rRes.json(), sRes.json()]);
      if (fData.success) setFaculties(fData.data.map((f: { facultyId: number; fullName: string; employeeCode: string }) => ({ facultyId: f.facultyId, fullName: f.fullName, employeeCode: f.employeeCode })));
      if (rData.success) setRooms(rData.data.map((r: { roomId: number; roomNumber: string; building: { code: string } }) => ({ roomId: r.roomId, roomNumber: r.roomNumber, buildingCode: r.building.code })));
      if (sData.success) setSlots(sData.data.map((s: { slotId: number; dayOfWeek: string; startTime: string; endTime: string }) => ({ slotId: s.slotId, dayOfWeek: s.dayOfWeek, startTime: s.startTime, endTime: s.endTime })));
    } catch { /* non-fatal — user sees empty dropdowns */ }
  }, [faculties.length, rooms.length, slots.length]);

  const handleEditEntry = useCallback(async (entry: TimetableEntry) => {
    await ensureOptions();
    setEditTarget(entry);
  }, [ensureOptions]);

  const handleEditSuccess = useCallback((updated: TimetableEntry) => {
    setEntries((prev) => prev.map((e) => e.entryId === updated.entryId ? updated : e));
    setEditTarget(null);
  }, []);

  const handleSwapRequest = useCallback((entry: TimetableEntry) => {
    if (!swapEntryA) {
      setSwapEntryA(entry);
    } else if (entry.entryId === swapEntryA.entryId) {
      // Clicking the same entry cancels the swap
      setSwapEntryA(null);
    } else {
      setSwapEntryB(entry);
    }
  }, [swapEntryA]);

  const handleSwapSuccess = useCallback((updatedA: TimetableEntry, updatedB: TimetableEntry) => {
    setEntries((prev) => prev.map((e) =>
      e.entryId === updatedA.entryId ? updatedA :
      e.entryId === updatedB.entryId ? updatedB : e
    ));
    setSwapEntryA(null);
    setSwapEntryB(null);
  }, []);

  // Cancel swap on Escape key
  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") { setSwapEntryA(null); setSwapEntryB(null); } };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const filteredEntries = useMemo(
    () => applyFilters(entries, filter),
    [entries, filter],
  );

  const overrideCount = useMemo(
    () => entries.filter((e) => e.isOverride).length,
    [entries],
  );

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <>
    <div className="space-y-6 text-gray-700">

      {/* Back navigation */}
      <button
        onClick={() => router.push("/timetable-result")}
        className="flex items-center gap-1.5 text-[12px] font-bold text-gray-400 hover:text-[#3B96FF] transition-colors"
      >
        <ArrowLeft size={14} />
        All Results
      </button>

      {/* Error banner */}
      {fetchError && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl text-[12px] font-medium bg-red-50 text-red-600 border border-red-100">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>{fetchError}</span>
        </div>
      )}

      {/* Publish success banner */}
      {publishSuccess && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl text-[12px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-100">
          <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
          <span>{publishSuccess}</span>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-gray-100 h-40 animate-pulse" />
          <div className="bg-white rounded-2xl border border-gray-100 h-16 animate-pulse" />
          <div className="bg-white rounded-2xl border border-gray-100 h-96 animate-pulse" />
        </div>
      )}

      {/* Main content */}
      {!loading && !fetchError && session && (
        <>
          {/* Session summary card */}
          <SessionSummaryCard
            session={session}
            entryCount={entries.length}
            overrideCount={overrideCount}
            sessionId={sessionId}
            onPublish={() => setPublishDialogOpen(true)}
          />

          {/* Export — reconnects the existing /api/export/session/[sessionId]/[format]
              endpoint (ADMIN only, already implemented and authorized). Not gated on
              publish status: the route itself has no such restriction — it exports
              whatever entries currently exist for this session. */}
          {entries.length > 0 && (
            <div className="flex items-center justify-end gap-1.5">
              {(["csv", "excel", "pdf"] as const).map((fmt) => (
                <a
                  key={fmt}
                  href={`/api/export/session/${sessionId}/${fmt}`}
                  download
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200
                             text-[11px] font-semibold text-gray-500 hover:text-[#3B96FF]
                             hover:border-[#3B96FF]/30 transition-all no-underline"
                >
                  <Download size={12} />
                  Export {fmt.toUpperCase()}
                </a>
              ))}
            </div>
          )}

          {/* Phase 27F: version badge + actions (published sessions only) */}
          {session.status === "published" && (
            <div className="flex items-center justify-between px-4 py-2.5 bg-white
                            rounded-xl border border-gray-100 shadow-[0_2px_8px_rgba(0,0,0,0.02)]">
              <div className="flex items-center gap-2">
                {activeVersionNum !== null ? (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg
                                   bg-[#EEF5FF] text-[#3B96FF] text-[11px] font-semibold">
                    <CheckCircle2 size={11} />
                    Version V{activeVersionNum} active
                  </span>
                ) : (
                  <span className="text-[11px] text-gray-400">No version saved yet</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setVersionHistoryOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200
                             text-[11px] font-medium text-gray-500 hover:text-[#3B96FF]
                             hover:border-[#3B96FF]/30 transition-all"
                >
                  <History size={12} />
                  Version History
                </button>
                <button
                  onClick={() => setSaveVersionOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg
                             bg-[#3B96FF] text-white text-[11px] font-semibold
                             hover:bg-[#2d84f0] transition-all shadow-sm"
                >
                  <BookmarkPlus size={12} />
                  Save Version
                </button>
              </div>
            </div>
          )}

          {/* Filters — only rendered when there are entries to filter */}
          {entries.length > 0 && (
            <TimetableFilters
              entries={entries}
              filter={filter}
              onChange={handleFilterChange}
              resultCount={filteredEntries.length}
            />
          )}

          {/* Timetable grid */}
          {entries.length > 0 ? (
            <TimetableGrid
              entries={filteredEntries}
              sessionStatus={session?.status}
              onEditEntry={handleEditEntry}
              onSwapRequest={handleSwapRequest}
              swapPending={swapEntryA}
            />
          ) : (
            /* Empty state — contextual message per session status */
            <div className="bg-white rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
              <div className="text-center py-16 px-6">
                {session.status === "running" && (
                  <>
                    <p className="text-[13px] font-bold text-gray-500 mb-1">Generation in progress</p>
                    <p className="text-[12px] text-gray-400">Timetable generation is currently running. Please wait and refresh.</p>
                  </>
                )}
                {session.status === "failed" && (
                  <>
                    <p className="text-[13px] font-bold text-red-500 mb-1">Run failed</p>
                    <p className="text-[12px] text-gray-400">
                      The last scheduling run failed. No timetable was generated.
                      Reset the session to pending and try again.
                    </p>
                  </>
                )}
                {session.status === "pending" && (
                  <>
                    <p className="text-[13px] font-bold text-gray-500 mb-1">Not yet run</p>
                    <p className="text-[12px] text-gray-400">
                      This session has not been run yet. Use the{" "}
                      <span className="font-semibold text-[#3B96FF]">Run</span> button (▶) on the
                      Scheduling Sessions page to generate a timetable.
                    </p>
                  </>
                )}
                {(session.status === "completed" || session.status === "published") && (
                  <>
                    <p className="text-[13px] font-bold text-gray-500 mb-1">No entries found</p>
                    <p className="text-[12px] text-gray-400">
                      The session completed but no timetable entries were generated.
                      Please review your section-course assignments.
                    </p>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Convergence chart */}
          <ConvergenceChart generations={stagingGenerations} />
        </>
      )}

      {/* Publish confirmation dialog */}
      {publishDialogOpen && session && (
        <PublishConfirmDialog
          session={session}
          onClose={() => setPublishDialogOpen(false)}
          onSuccess={handlePublishSuccess}
        />
      )}
    </div>

      {/* Edit entry modal */}
      {editTarget && (
        <EditEntryModal
          entry={editTarget}
          faculties={faculties}
          rooms={rooms}
          slots={slots}
          onClose={() => setEditTarget(null)}
          onSuccess={handleEditSuccess}
        />
      )}

      {/* Swap entries modal — only opens when both A and B are selected */}
      {swapEntryA && swapEntryB && (
        <SwapEntriesModal
          entryA={swapEntryA}
          entryB={swapEntryB}
          onClose={() => { setSwapEntryA(null); setSwapEntryB(null); }}
          onSuccess={handleSwapSuccess}
        />
      )}

      {/* Phase 27F: Save Version modal */}
      {saveVersionOpen && session && (
        <SaveVersionModal
          termId={session.term.termId}
          entryCount={entries.length}
          onClose={() => setSaveVersionOpen(false)}
          onSuccess={() => { setSaveVersionOpen(false); void refreshActiveVersion(); }}
        />
      )}

      {/* Phase 27F: Version History + compare + restore panel */}
      {versionHistoryOpen && session && (
        <VersionHistoryPanel
          termId={session.term.termId}
          currentVersionId={activeVersionId}
          onClose={() => setVersionHistoryOpen(false)}
          onRestoreSuccess={() => {
            // Sequential: wait for timetable data before refreshing the badge.
            // fetchData() updates session (including term info); running
            // refreshActiveVersion() after ensures it always reads settled state.
            void (async () => {
              await fetchData();
              await refreshActiveVersion();
            })();
          }}
        />
      )}
    </>
  );
}