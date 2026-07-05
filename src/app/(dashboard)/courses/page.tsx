"use client";

import React, { useState, useEffect, useCallback } from "react";
import CourseFormModal from "@/components/courses/CourseFormModal";
import { BookOpen, Plus, Trash2, Edit } from "lucide-react";

interface Course {
  courseId:              number;
  departmentId:          number;
  code:                  string;
  name:                  string;
  creditTheory:          number;
  creditLab:             number;
  courseType:            "pure_theory" | "hybrid" | "pure_practical" | "short_course";
  requiredEquipment:     string | null;
  maxStudentsPerSession: number;
  isActive:              boolean;
  department?: {
    departmentId: number;
    name:         string;
    code:         string;
  };
  _count?: {
    curriculumCourses:        number;
    facultyExpertise:         number;
    timetableEntries:         number;
    sectionCourseAssignments: number;
    prerequisites:            number;
    prerequisiteFor:          number;
  };
}

const COURSE_TYPE_LABELS: Record<string, string> = {
  pure_theory:    "Theory",
  hybrid:         "Hybrid",
  pure_practical: "Practical",
  short_course:   "Short",
};

const COURSE_TYPE_COLORS: Record<string, string> = {
  pure_theory:    "bg-blue-50 text-blue-600 border-blue-100",
  hybrid:         "bg-purple-50 text-purple-600 border-purple-100",
  pure_practical: "bg-orange-50 text-orange-600 border-orange-100",
  short_course:   "bg-gray-50 text-gray-600 border-gray-100",
};

export default function CoursesPage() {
  const [courses,         setCourses]         = useState<Course[]>([]);
  const [loading,         setLoading]         = useState(true);
  const [isModalOpen,     setIsModalOpen]     = useState(false);
  const [selectedCourse,  setSelectedCourse]  = useState<Course | null>(null);

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const fetchCourses = useCallback(async () => {
    setLoading(true);
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch("/api/courses", {
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
      });

      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setCourses(result.data);
      } else {
        setCourses([]);
      }
    } catch (err) {
      console.error("Failed to fetch courses", err);
      setCourses([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCourses();
  }, [fetchCourses]);

  const toggleActive = async (course: Course) => {
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/courses?id=${course.courseId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
        body: JSON.stringify({ isActive: !course.isActive }),
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchCourses();
      } else {
        alert(result.message || "Failed to update course status.");
      }
    } catch {
      alert("Network error while updating course status.");
    }
  };

  const handleDelete = async (courseId: number) => {
    if (!confirm("Delete this course? This cannot be undone.")) return;
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/courses?id=${courseId}`, {
        method:  "DELETE",
        headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchCourses();
      } else {
        alert(result.message || "Unable to delete this course.");
      }
    } catch {
      alert("Network error while deleting the course.");
    }
  };

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <BookOpen size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Courses</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Manage courses, credit structures, and scheduling requirements
            </p>
          </div>
        </div>
        <button
          onClick={() => { setSelectedCourse(null); setIsModalOpen(true); }}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
        >
          <Plus size={16} />
          <span>Create Course</span>
        </button>
      </div>

      {/* Table */}
      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-gray-950">Course Registry</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Total Courses: {courses.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading courses...
          </div>
        ) : courses.length === 0 ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No courses found. Create one to get started.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Course</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Department</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Type</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Credits</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Capacity</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Status</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {courses.map((course) => (
                  <tr key={course.courseId} className="hover:bg-gray-50/60 transition-colors group">
                    <td className="py-3.5 px-4">
                      <span className="text-[#3B96FF] font-bold text-[14px] block">{course.code}</span>
                      <span className="text-[11px] text-gray-400 block font-normal">{course.name}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="text-[12px] font-bold text-gray-700 block">{course.department?.code ?? "—"}</span>
                      <span className="text-[11px] text-gray-400 font-normal">{course.department?.name ?? "—"}</span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border inline-block ${COURSE_TYPE_COLORS[course.courseType] ?? ""}`}>
                        {COURSE_TYPE_LABELS[course.courseType] ?? course.courseType}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-medium block">
                        {course.creditTheory}T
                        {course.creditLab > 0 && ` + ${course.creditLab}L`}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {course.maxStudentsPerSession}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button onClick={() => toggleActive(course)}>
                        {course.isActive ? (
                          <span className="text-emerald-600 bg-emerald-50 border border-emerald-100 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center justify-center max-w-[75px] mx-auto">
                            Active
                          </span>
                        ) : (
                          <span className="text-red-500 bg-red-50 border border-red-100 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center justify-center max-w-[75px] mx-auto">
                            Inactive
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-1">
                      <button
                        onClick={() => { setSelectedCourse(course); setIsModalOpen(true); }}
                        className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Edit size={15} />
                      </button>
                      <button
                        onClick={() => handleDelete(course.courseId)}
                        className="p-1.5 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <CourseFormModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setSelectedCourse(null); }}
        onSuccess={fetchCourses}
        courseToEdit={selectedCourse}
      />
    </div>
  );
}