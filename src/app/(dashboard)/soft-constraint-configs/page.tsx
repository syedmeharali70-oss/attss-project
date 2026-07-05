"use client";

import React, { useState, useEffect, useCallback } from "react";
import SoftConstraintConfigFormModal from "@/components/soft-constraint-configs/SoftConstraintConfigFormModal";
import { SlidersHorizontal, Plus, Trash2, Edit, AlertCircle } from "lucide-react";

interface SoftConstraintConfig {
  configId:       number;
  sessionId:      number | null;
  constraintName: string;
  weight:         number;
  description:    string | null;
  isActive:       boolean;
  createdAt:      string;
  updatedAt:      string;
  session?: {
    sessionId: number;
    status:    string;
    algorithm: string;
    term?: { termId: number; label: string };
  } | null;
}

export default function SoftConstraintConfigsPage() {
  const [configs,        setConfigs]        = useState<SoftConstraintConfig[]>([]);
  const [loading,        setLoading]        = useState(true);
  const [fetchError,     setFetchError]     = useState<string | null>(null);
  const [isModalOpen,    setIsModalOpen]    = useState(false);
  const [selectedConfig, setSelectedConfig] = useState<SoftConstraintConfig | null>(null);

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const fetchConfigs = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch("/api/soft-constraint-configs", {
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
      });

      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setConfigs(result.data);
      } else {
        setConfigs([]);
        setFetchError(result.message || "Failed to load constraint configurations.");
      }
    } catch (err) {
      console.error("Failed to fetch soft constraint configs", err);
      setConfigs([]);
      setFetchError("Network error while loading constraint configurations.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConfigs();
  }, [fetchConfigs]);

  const toggleActive = async (config: SoftConstraintConfig) => {
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/soft-constraint-configs?id=${config.configId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
        body: JSON.stringify({ isActive: !config.isActive }),
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchConfigs();
      } else {
        alert(result.message || "Failed to toggle active state.");
      }
    } catch {
      alert("Network error while updating configuration.");
    }
  };

  const handleDelete = async (configId: number) => {
    if (!confirm("Delete this constraint configuration? This cannot be undone.")) return;
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/soft-constraint-configs?id=${configId}`, {
        method:  "DELETE",
        headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchConfigs();
      } else {
        alert(result.message || "Unable to delete this configuration.");
      }
    } catch {
      alert("Network error while deleting the configuration.");
    }
  };

  // Determine if a config is editable based on its session's status
  const isEditable = (config: SoftConstraintConfig): boolean => {
    if (config.session == null) return true; // global — always editable
    return config.session.status !== 'running' && config.session.status !== 'published';
  };

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <SlidersHorizontal size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Soft Constraint Config</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Configure constraint weights for timetable generation
            </p>
          </div>
        </div>
        <button
          onClick={() => { setSelectedConfig(null); setIsModalOpen(true); }}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
        >
          <Plus size={16} />
          <span>Add Config</span>
        </button>
      </div>

      {fetchError && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl text-[12px] font-medium bg-red-50 text-red-600 border border-red-100">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>{fetchError}</span>
        </div>
      )}

      {/* Table */}
      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-gray-950">Constraint Registry</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Total: {configs.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading configurations...
          </div>
        ) : configs.length === 0 && !fetchError ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No constraint configurations defined yet. Create global defaults or session-specific weights.
          </div>
        ) : configs.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Constraint</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Session</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Weight</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Active</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {configs.map((c) => (
                  <tr key={c.configId} className="hover:bg-gray-50/60 transition-colors group">
                    <td className="py-3.5 px-4">
                      <span className="text-[#3B96FF] font-bold text-[14px] block">
                        {c.constraintName}
                      </span>
                      {c.description && (
                        <span className="text-[11px] text-gray-400 block font-normal max-w-[220px] truncate" title={c.description}>
                          {c.description}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {c.session != null ? (
                        <>
                          <span className="text-[12px] font-bold text-gray-700 block">
                            Session #{c.session.sessionId}
                          </span>
                          <span className="text-[11px] text-gray-400 font-normal">
                            {c.session.term?.label ?? "?"} · {c.session.status}
                          </span>
                        </>
                      ) : (
                        <span className="text-[11px] font-bold text-purple-600 bg-purple-50 border border-purple-100 px-2.5 py-0.5 rounded-full inline-block">
                          Global Template
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                        {Number(c.weight).toFixed(2)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button
                        onClick={() => isEditable(c) ? toggleActive(c) : undefined}
                        disabled={!isEditable(c)}
                        className="disabled:cursor-not-allowed"
                      >
                        {c.isActive ? (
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
                      {isEditable(c) && (
                        <>
                          <button
                            onClick={() => { setSelectedConfig(c); setIsModalOpen(true); }}
                            className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                          >
                            <Edit size={15} />
                          </button>
                          <button
                            onClick={() => handleDelete(c.configId)}
                            className="p-1.5 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all"
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      <SoftConstraintConfigFormModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setSelectedConfig(null); }}
        onSuccess={fetchConfigs}
        configToEdit={selectedConfig}
      />
    </div>
  );
}