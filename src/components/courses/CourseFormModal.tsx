'use client';

import React, { useState, useEffect } from 'react';
import { X, Loader2, Plus } from 'lucide-react';

interface CourseFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  courseToEdit?: any;
}

export default function CourseFormModal({ isOpen, onClose, onSuccess, courseToEdit }: CourseFormModalProps) {
  const [formData, setFormData] = useState({
    courseCode: '',
    courseName: '',
    department: '',
    creditHours: 3,
    theoryHoursPerWeek: 3,
    labHoursPerWeek: 0,
    requiresLab: false,
    requiredEquipment: '',
    maxStudentsPerSession: 60
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (courseToEdit) {
      setFormData({
        courseCode: courseToEdit.courseCode,
        courseName: courseToEdit.courseName,
        department: courseToEdit.department,
        creditHours: courseToEdit.creditHours,
        theoryHoursPerWeek: courseToEdit.theoryHoursPerWeek,
        labHoursPerWeek: courseToEdit.labHoursPerWeek,
        requiresLab: courseToEdit.requiresLab,
        requiredEquipment: courseToEdit.requiredEquipment || '',
        maxStudentsPerSession: courseToEdit.maxStudentsPerSession || 60
      });
    } else {
      setFormData({
        courseCode: '',
        courseName: '',
        department: '',
        creditHours: 3,
        theoryHoursPerWeek: 3,
        labHoursPerWeek: 0,
        requiresLab: false,
        requiredEquipment: '',
        maxStudentsPerSession: 60
      });
    }
  }, [courseToEdit, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const url = courseToEdit ? `/api/courses?id=${courseToEdit.id}` : '/api/courses';
    const method = courseToEdit ? 'PUT' : 'POST';

    const getAuthToken = () => {
      if (typeof window === 'undefined') return '';
      const match = document.cookie.match(new RegExp('(^| )token=([^;]+)'));
      return match ? match[2] : '';
    };

    try {
      const token = getAuthToken();
      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(formData)
      });

      const resData = await response.json();

      if (!resData.success) {
        throw new Error(resData.message || 'Validation failed.');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 animate-in fade-in zoom-in-95 duration-150 text-gray-700">
        
        {/* Clean Header Match */}
        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <div>
            <h3 className="text-[14px] font-bold text-gray-950">
              {courseToEdit ? 'Edit Course Settings' : 'Add New Subject'}
            </h3>
          </div>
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

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Course Code *</label>
              <input
                type="text"
                required
                placeholder="e.g., CS-101"
                disabled={!!courseToEdit}
                value={formData.courseCode}
                onChange={(e) => setFormData({ ...formData, courseCode: e.target.value.toUpperCase() })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800 disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Department *</label>
              <input
                type="text"
                required
                placeholder="e.g., Computer Science"
                value={formData.department}
                onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Course Title Name *</label>
            <input
              type="text"
              required
              placeholder="e.g., Programming Fundamentals"
              value={formData.courseName}
              onChange={(e) => setFormData({ ...formData, courseName: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Credit Hours</label>
              <input
                type="number"
                min={1}
                max={6}
                value={formData.creditHours}
                onChange={(e) => setFormData({ ...formData, creditHours: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-[13px] font-medium focus:outline-none focus:border-[#3B96FF]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Theory Hours</label>
              <input
                type="number"
                min={0}
                value={formData.theoryHoursPerWeek}
                onChange={(e) => setFormData({ ...formData, theoryHoursPerWeek: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-[13px] font-medium focus:outline-none focus:border-[#3B96FF]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Lab Hours</label>
              <input
                type="number"
                min={0}
                value={formData.labHoursPerWeek}
                onChange={(e) => setFormData({ ...formData, labHoursPerWeek: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-[13px] font-medium focus:outline-none focus:border-[#3B96FF]"
              />
            </div>
          </div>

          <div className="bg-gray-50/50 p-4 rounded-xl flex items-center justify-between border border-gray-100">
            <div>
              <span className="block text-[13px] font-bold text-gray-900">Requires Laboratory</span>
              <span className="block text-[11px] text-gray-400 font-medium mt-0.5">Toggle context setup if lab facilities are needed</span>
            </div>
            <input
              type="checkbox"
              checked={formData.requiresLab}
              onChange={(e) => setFormData({ ...formData, requiresLab: e.target.checked, labHoursPerWeek: e.target.checked ? 3 : 0 })}
              className="w-4 h-4 rounded border-gray-300 focus:ring-[#3B96FF] accent-[#3B96FF] cursor-pointer"
            />
          </div>

          {formData.requiresLab && (
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Required Equipment</label>
              <textarea
                placeholder="e.g., Core specifications, compilers..."
                value={formData.requiredEquipment}
                onChange={(e) => setFormData({ ...formData, requiredEquipment: e.target.value })}
                className="w-full px-4 py-2 border border-gray-200 rounded-xl text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] h-20 resize-none"
              />
            </div>
          )}

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Max Capacity Size</label>
            <input
              type="number"
              min={10}
              max={150}
              value={formData.maxStudentsPerSession}
              onChange={(e) => setFormData({ ...formData, maxStudentsPerSession: Number(e.target.value) })}
              className="w-full px-4 py-2 border border-gray-200 rounded-xl text-[13px] font-medium focus:outline-none focus:border-[#3B96FF]"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-50 bg-white">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-gray-200 text-gray-600 rounded-xl text-[13px] font-bold hover:bg-gray-50 transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] shadow-[0_4px_12px_rgba(59,150,255,0.15)] transition-all flex items-center gap-2"
            >
              {loading ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>{courseToEdit ? 'Save Changes' : 'Create Course'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}