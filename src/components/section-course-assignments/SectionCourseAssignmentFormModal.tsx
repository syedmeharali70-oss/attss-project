"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Loader2, Plus, AlertCircle } from "lucide-react";

interface SessionOption {
  sessionId: number;
  status:    string;
  algorithm: string;
  term?: { label: string };
}

interface SectionOption {
  sectionId:      number;
  sectionLabel:   string;
  semesterNumber: number;
  shift:          string;
  curriculum?: {
    curriculumId: number;
    versionLabel: string;
    program?: { code: string; name: string };
  };
}

interface CourseOption {
  courseId:   number;
  code:       string;
  name:       string;
  courseType: string;
  isActive:   boolean;
}

interface FacultyOption {
  facultyId:    number;
  employeeCode: string;
  fullName:     string;
  isActive:     boolean;
}

interface RoomOption {
  roomId:     number;
  roomNumber: string;
  roomType:   string;
  capacity:   number;
  isActive:   boolean;
  building?: { code: string; name: string };
}

interface SectionCourseAssignment {
  assignmentId:          number;
  sessionId:             number;
  sectionId:             number;
  courseId:              number;
  facultyId:             number | null;
  roomId:                number | null;
  isElective:            boolean;
  isRepeat:              boolean;
  respectsFacultyPolicy: boolean;
  overrideNotes:         string | null;
}

interface SectionCourseAssignmentFormModalProps {
  isOpen:            boolean;
  onClose:           () => void;
  onSuccess:         () => void;
  assignmentToEdit?: SectionCourseAssignment | null;
  defaultSessionId?: number;
}

export default function SectionCourseAssignmentFormModal({
  isOpen,
  onClose,
  onSuccess,
  assignmentToEdit,
  defaultSessionId,
}: SectionCourseAssignmentFormModalProps) {
  const [formData, setFormData] = useState({
    sessionId:             0,
    sectionId:             0,
    courseId:              0,
    facultyId:             "" as string,
    roomId:                "" as string,
    isElective:            false,
    isRepeat:              false,
    respectsFacultyPolicy: true,
    overrideNotes:         "",
  });

  const [sessions,    setSessions]    = useState<SessionOption[]>([]);
  const [sections,    setSections]    = useState<SectionOption[]>([]);
  const [courses,     setCourses]     = useState<CourseOption[]>([]);
  const [faculty,     setFaculty]     = useState<FacultyOption[]>([]);
  const [rooms,       setRooms]       = useState<RoomOption[]>([]);
  const [loadingDeps, setLoadingDeps] = useState(false);
  const [depsError,   setDepsError]   = useState<string | null>(null);
  const [submitting,  setSubmitting]  = useState(false);
  const [error,       setError]       = useState<string | null>(null);

  const submitLockRef = useRef(false);
  const isEdit = !!assignmentToEdit;

  const getAuthHeaders = () => {
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    const token = match ? match[2] : "";
    const role  = localStorage.getItem("role") || "ADMIN";
    return {
      "Content-Type": "application/json",
      Authorization:  `Bearer ${token}`,
      "x-user-role":  role,
    };
  };

  useEffect(() => {
    if (!isOpen) return;

    setLoadingDeps(true);
    setDepsError(null);

    const controller = new AbortController();
    const headers    = getAuthHeaders();

    Promise.all([
      fetch("/api/scheduling-sessions", { headers, signal: controller.signal }).then((r) => r.json()),
      fetch("/api/sections?isActive=true",  { headers, signal: controller.signal }).then((r) => r.json()),
      fetch("/api/courses?isActive=true",   { headers, signal: controller.signal }).then((r) => r.json()),
      fetch("/api/faculty?isActive=true",   { headers, signal: controller.signal }).then((r) => r.json()),
      fetch("/api/rooms?isActive=true",     { headers, signal: controller.signal }).then((r) => r.json()),
    ])
      .then(([sessRes, secRes, corRes, facRes, romRes]) => {
        if (sessRes.success) setSessions(sessRes.data);
        if (secRes.success)  setSections(secRes.data);
        if (corRes.success)  setCourses(corRes.data);
        if (facRes.success)  setFaculty(facRes.data);
        if (romRes.success)  setRooms(romRes.data);
        if (!sessRes.success || !secRes.success || !corRes.success) {
          setDepsError("Some required data failed to load. Please close and retry.");
        }
      })
      .catch((err) => {
        if (err.name === "AbortError") return;
        setDepsError("Network error while loading form data.");
      })
      .finally(() => setLoadingDeps(false));

    return () => controller.abort();
  }, [isOpen]);

  useEffect(() => {
    if (assignmentToEdit) {
      setFormData({
        sessionId:             assignmentToEdit.sessionId,
        sectionId:             assignmentToEdit.sectionId,
        courseId:              assignmentToEdit.courseId,
        facultyId:             assignmentToEdit.facultyId != null ? String(assignmentToEdit.facultyId) : "",
        roomId:                assignmentToEdit.roomId    != null ? String(assignmentToEdit.roomId)    : "",
        isElective:            assignmentToEdit.isElective,
        isRepeat:              assignmentToEdit.isRepeat,
        respectsFacultyPolicy: assignmentToEdit.respectsFacultyPolicy,
        overrideNotes:         assignmentToEdit.overrideNotes ?? "",
      });
    } else {
      setFormData({
        sessionId: defaultSessionId ?? 0, sectionId: 0, courseId: 0,
        facultyId: "", roomId: "", isElective: false, isRepeat: false,
        respectsFacultyPolicy: true, overrideNotes: "",
      });
    }
    setError(null);
  }, [assignmentToEdit, isOpen, defaultSessionId]);

  if (!isOpen) return null;

  // Point 2: derive editable sessions for the dropdown and empty-state detection
  const editableSessions = sessions.filter(
    (s) => s.status !== 'running' && s.status !== 'published'
  );
  const noEditableSessions = !loadingDeps && !isEdit && editableSessions.length === 0;

  // Point 3: label builders for section, faculty, room
  const sectionLabel = (s: SectionOption): string => {
    const prog = s.curriculum?.program?.code ?? "?";
    const sem  = `Semester ${s.semesterNumber}`;
    const sec  = `Section ${s.sectionLabel}`;
    const shift = s.shift === "MORNING" ? "Morning" : s.shift === "EVENING" ? "Evening" : s.shift;
    return `${prog} · ${sem} · ${sec} · ${shift}`;
  };

  const facultyLabel = (f: FacultyOption): string =>
    `${f.employeeCode} — ${f.fullName}`;

  const roomLabel = (r: RoomOption): string => {
    const bldg = r.building ? `${r.building.name} (${r.building.code})` : "";
    return bldg ? `${bldg} — ${r.roomNumber}` : r.roomNumber;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    if (!formData.sessionId || !formData.sectionId || !formData.courseId) {
      setError("Session, Section, and Course are required.");
      setSubmitting(false);
      submitLockRef.current = false;
      return;
    }

    const url    = isEdit
      ? `/api/section-course-assignments?id=${assignmentToEdit!.assignmentId}`
      : "/api/section-course-assignments";
    const method = isEdit ? "PUT" : "POST";

    const payload: Record<string, unknown> = isEdit
      ? {
          facultyId:             formData.facultyId === "" ? null : Number(formData.facultyId),
          roomId:                formData.roomId    === "" ? null : Number(formData.roomId),
          isElective:            formData.isElective,
          isRepeat:              formData.isRepeat,
          respectsFacultyPolicy: formData.respectsFacultyPolicy,
          overrideNotes:         formData.overrideNotes.trim() || null,
        }
      : {
          sessionId:             Number(formData.sessionId),
          sectionId:             Number(formData.sectionId),
          courseId:              Number(formData.courseId),
          facultyId:             formData.facultyId === "" ? null : Number(formData.facultyId),
          roomId:                formData.roomId    === "" ? null : Number(formData.roomId),
          isElective:            formData.isElective,
          isRepeat:              formData.isRepeat,
          respectsFacultyPolicy: formData.respectsFacultyPolicy,
          overrideNotes:         formData.overrideNotes.trim() || null,
        };

    try {
      const response = await fetch(url, {
        method,
        headers: getAuthHeaders(),
        body:    JSON.stringify(payload),
      });

      const resData = await response.json();
      if (!response.ok || !resData.success) {
        throw new Error(resData.message || "Failed to save assignment.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "An error occurred while saving.");
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">

        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <h3 className="text-[14px] font-bold text-gray-950">
            {isEdit ? "Edit Assignment" : "Create Assignment"}
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 bg-red-50 border border-red-100 text-red-600 text-[12px] font-medium rounded-xl">
              {error}
            </div>
          )}
          {depsError && (
            <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-100 text-amber-700 text-[12px] font-medium rounded-xl">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{depsError}</span>
            </div>
          )}

          {!isEdit ? (
            <>
              <div>
                <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                  Scheduling Session *
                </label>
                <select
                  required
                  value={formData.sessionId}
                  disabled={loadingDeps}
                  onChange={(e) => setFormData({ ...formData, sessionId: Number(e.target.value) })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all disabled:bg-gray-50"
                >
                  <option value={0} disabled>
                    {loadingDeps ? "Loading sessions..." : "Select a scheduling session"}
                  </option>
                  {/* Point 2: only editable sessions rendered */}
                  {editableSessions.map((s) => (
                    <option key={s.sessionId} value={s.sessionId}>
                      Session #{s.sessionId} — {s.term?.label ?? "?"} [{s.status}]
                    </option>
                  ))}
                </select>
                {/* Point 2: empty-state message when all sessions are locked */}
                {noEditableSessions && (
                  <p className="text-[11px] text-amber-600 mt-1.5 font-medium">
                    No editable scheduling sessions available. Sessions that are running or published cannot receive new assignments.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4">
                <div>
                  <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                    Section *
                  </label>
                  <select
                    required
                    value={formData.sectionId}
                    disabled={loadingDeps}
                    onChange={(e) => setFormData({ ...formData, sectionId: Number(e.target.value) })}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all disabled:bg-gray-50"
                  >
                    <option value={0} disabled>Select a section</option>
                    {/* Point 3: descriptive section labels */}
                    {sections.map((s) => (
                      <option key={s.sectionId} value={s.sectionId}>
                        {sectionLabel(s)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                    Course *
                  </label>
                  <select
                    required
                    value={formData.courseId}
                    disabled={loadingDeps}
                    onChange={(e) => setFormData({ ...formData, courseId: Number(e.target.value) })}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all disabled:bg-gray-50"
                  >
                    <option value={0} disabled>Select a course</option>
                    {courses.map((c) => (
                      <option key={c.courseId} value={c.courseId}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: "Session", value: `Session #${assignmentToEdit!.sessionId}` },
                { label: "Section", value: `Section #${assignmentToEdit!.sectionId}` },
                { label: "Course",  value: `Course #${assignmentToEdit!.courseId}` },
              ].map((f) => (
                <div key={f.label}>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1 uppercase tracking-wider">{f.label}</label>
                  <div className="px-3 py-2 rounded-xl border border-gray-100 bg-gray-50 text-[12px] text-gray-500 font-medium">
                    {f.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Optional hint fields — Point 3: descriptive labels */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Faculty Hint
              </label>
              <select
                value={formData.facultyId}
                disabled={loadingDeps}
                onChange={(e) => setFormData({ ...formData, facultyId: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all disabled:bg-gray-50"
              >
                <option value="">No preference</option>
                {faculty.map((f) => (
                  <option key={f.facultyId} value={f.facultyId}>
                    {facultyLabel(f)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Room Hint
              </label>
              <select
                value={formData.roomId}
                disabled={loadingDeps}
                onChange={(e) => setFormData({ ...formData, roomId: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all disabled:bg-gray-50"
              >
                <option value="">No preference</option>
                {rooms.map((r) => (
                  <option key={r.roomId} value={r.roomId}>
                    {roomLabel(r)} (cap. {r.capacity})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Policy flags */}
          <div className="space-y-2">
            {[
              { key: "isElective",            label: "Elective course",                  desc: "Student may opt out of this course" },
              { key: "isRepeat",              label: "Repeat course",                    desc: "Student is repeating a previously failed course" },
              { key: "respectsFacultyPolicy", label: "Respects faculty workload policy", desc: "Uncheck to override workload limits for this assignment" },
            ].map(({ key, label, desc }) => (
              <label
                key={key}
                className="flex items-start gap-3 px-4 py-3 rounded-xl border border-gray-200 cursor-pointer hover:border-[#3B96FF] transition-all"
              >
                <input
                  type="checkbox"
                  checked={formData[key as keyof typeof formData] as boolean}
                  onChange={(e) => setFormData({ ...formData, [key]: e.target.checked })}
                  className="mt-0.5 w-4 h-4 accent-[#3B96FF]"
                />
                <div>
                  <span className="text-[13px] font-bold text-gray-700 block">{label}</span>
                  <span className="text-[11px] text-gray-400 font-normal">{desc}</span>
                </div>
              </label>
            ))}
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Override Notes <span className="text-gray-400 font-normal normal-case">(optional)</span>
            </label>
            <input
              type="text"
              placeholder="Reason for policy override or special assignment note"
              value={formData.overrideNotes}
              onChange={(e) => setFormData({ ...formData, overrideNotes: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-50">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-gray-200 text-gray-600 rounded-xl text-[13px] font-bold hover:bg-gray-50 transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || loadingDeps || noEditableSessions}
              className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] shadow-[0_4px_12px_rgba(59,150,255,0.15)] transition-all flex items-center gap-2 disabled:bg-blue-300 disabled:cursor-not-allowed"
            >
              {submitting ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>{isEdit ? "Save Changes" : "Create Assignment"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}