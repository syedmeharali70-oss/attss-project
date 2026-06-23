'use client';

import React, { useState, useEffect, useCallback } from 'react';
import CourseFormModal from '@/components/courses/CourseFormModal';
import { BookOpen, Plus, Trash2, Edit } from 'lucide-react';

export default function AdminCoursesPage() {
  const [courses, setCourses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<any | null>(null);

  const [deptFilter, setDeptFilter] = useState('');
  const [labFilter, setLabFilter] = useState('ALL');

  const getAuthToken = () => {
    if (typeof window === 'undefined') return '';
    const match = document.cookie.match(new RegExp('(^| )token=([^;]+)'));
    return match ? match[2] : '';
  };

  const fetchCourses = useCallback(async () => {
    setLoading(true);
    try {
      let query = '/api/courses';
      const params = new URLSearchParams();
      if (deptFilter) params.append('department', deptFilter);
      
      if (params.toString()) query += `?${params.toString()}`;

      const token = getAuthToken();
      const res = await fetch(query, {
        method: 'GET',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      
      const resData = await res.json();
      if (resData.success) {
        let filteredData = resData.data || [];
        if (labFilter !== 'ALL') {
          const targetBool = labFilter === 'true';
          filteredData = filteredData.filter((c: any) => c.requiresLab === targetBool);
        }
        setCourses(filteredData);
      }
    } catch (err) {
      console.error('Failed fetching courses data', err);
    } finally {
      setLoading(false);
    }
  }, [deptFilter, labFilter]);

  useEffect(() => {
    fetchCourses();
  }, [fetchCourses]);

  const handleDeactivate = async (id: number) => {
    if (!confirm('Are you sure you want to delete this course?')) return;
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/courses?id=${id}`, {
        method: 'DELETE',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (data.success) {
        fetchCourses();
      } else {
        alert(data.message);
      }
    } catch (err) {
      alert('Error during course deletion.');
    }
  };

  return (
    <div className="space-y-8 text-gray-700">
      {/* 📘 Header Title Group */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <BookOpen size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Courses Management</h2>
            <p className="text-[12px] text-gray-400 font-medium">Configure academic catalog distributions and credit parameters</p>
          </div>
        </div>
        <button
          onClick={() => { setSelectedCourse(null); setIsModalOpen(true); }}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
        >
          <Plus size={16} />
          <span>Add Academic Course</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] flex flex-col md:flex-row gap-5 items-center">
        <div className="w-full md:w-72">
          <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Search Department</label>
          <input
            type="text"
            placeholder="Search by department..."
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="w-full px-4 py-2 border border-gray-200 rounded-xl text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] text-gray-800 transition-all"
          />
        </div>
        <div className="w-full md:w-48">
          <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Lab Prerequisite</label>
          <select
            value={labFilter}
            onChange={(e) => setLabFilter(e.target.value)}
            className="w-full px-3 py-2 border border-gray-200 rounded-xl text-[13px] font-semibold bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF]"
          >
            <option value="ALL">Show All Classes</option>
            <option value="true">Requires Lab Only</option>
            <option value="false">Pure Theory Only</option>
          </select>
        </div>
      </div>

      {/* Table Section */}
      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-gray-950">Active Courses Database</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Total: {courses.length} Records
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading courses database layout...
          </div>
        ) : courses.length === 0 ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No courses matching the filter configurations found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Code</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Subject Name</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Department</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Cr. Hours</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Type</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {courses.map((course) => (
                  <tr key={course.id} className="hover:bg-gray-50/60 transition-colors group">
                    <td className="py-3.5 px-4 text-[#3B96FF] font-bold">{course.courseCode}</td>
                    <td className="py-3.5 px-4 text-gray-950 font-medium">{course.courseName}</td>
                    <td className="py-3.5 px-4 text-gray-400 font-medium">{course.department}</td>
                    <td className="py-3.5 px-4 text-center">{course.creditHours}</td>
                    <td className="py-3.5 px-4 text-center">
                      {course.requiresLab ? (
                        <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 text-purple-600 border border-purple-100">LAB</span>
                      ) : (
                        <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-[#3B96FF] border border-blue-100">THEORY</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-1">
                      <button
                        onClick={() => { setSelectedCourse(course); setIsModalOpen(true); }}
                        className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                        title="Edit Course"
                      >
                        <Edit size={15} />
                      </button>
                      <button
                        onClick={() => handleDeactivate(course.id)}
                        disabled={course.isActive === false}
                        className="p-1.5 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all disabled:opacity-30"
                        title="Deactivate Course"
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