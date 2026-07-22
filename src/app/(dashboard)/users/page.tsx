"use client";

/**
 * src/app/(dashboard)/users/page.tsx
 *
 * User Management — Admin page to list and deactivate/reactivate user accounts.
 *
 * Features:
 *   - Search by name or email
 *   - Filter by role (Admin / Faculty / Student)
 *   - Filter by status (Active / Inactive)
 *   - Toggle isActive with a single click (optimistic update, rollback on error)
 *   - Cannot deactivate the currently logged-in admin's own account
 *
 * Data: GET /api/users, PATCH /api/users/[userId]
 * Auth: ADMIN only. Middleware enforces this; page also guards via localStorage.
 */

import React, { useEffect, useState, useCallback } from "react";
import { useRouter }    from "next/navigation";
import {
  Users, Search, ShieldCheck, BookOpen, GraduationCap,
  CheckCircle2, XCircle, AlertCircle, Loader2,
} from "lucide-react";
import { apiFetch }     from "@/lib/apiFetch";
import { getHomeRoute } from "@/lib/auth/homeRoutes";

// ── Types ─────────────────────────────────────────────────────────────────────

interface UserRecord {
  userId:      number;
  name:        string;
  email:       string;
  role:        string;   // "ADMIN" | "FACULTY" | "STUDENT"
  isActive:    boolean;
  createdAt:   string;
  facultyType: string | null;  // 'Permanent'|'Visiting'|'Contractual' for FACULTY, null otherwise
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const ROLE_CONFIG: Record<string, {
  label: string; icon: React.ElementType; bg: string; text: string;
}> = {
  ADMIN:   { label: "Admin",   icon: ShieldCheck,   bg: "bg-red-50",    text: "text-red-600"    },
  FACULTY: { label: "Faculty", icon: BookOpen,       bg: "bg-purple-50", text: "text-purple-600" },
  STUDENT: { label: "Student", icon: GraduationCap,  bg: "bg-blue-50",  text: "text-blue-600"   },
};

function RoleBadge({ role }: { role: string }) {
  const cfg  = ROLE_CONFIG[role] ?? ROLE_CONFIG.STUDENT;
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full
                      text-[11px] font-bold ${cfg.bg} ${cfg.text}`}>
      <Icon size={10} />
      {cfg.label}
    </span>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function UsersPage() {
  const router = useRouter();

  // ── Auth ──────────────────────────────────────────────────────────────────
  const [authChecked, setAuthChecked] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);

  useEffect(() => {
    const role = localStorage.getItem("role")?.toUpperCase();
    if (role !== "ADMIN") {
      router.replace(getHomeRoute(role));
      return;
    }
    setAuthChecked(true);
  }, [router]);

  // Resolve own userId so we can prevent self-deactivation in the UI
  useEffect(() => {
    if (!authChecked) return;
    apiFetch("/api/auth/me")
      .then((r) => r.json())
      .then((j) => { if (j.success) setCurrentUserId(j.user.id); })
      .catch(() => {});
  }, [authChecked]);

  // ── Filters ───────────────────────────────────────────────────────────────
  const [search,   setSearch]   = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  // ── Data ──────────────────────────────────────────────────────────────────
  const [users,   setUsers]   = useState<UserRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  // ── Inline error for toggle actions ──────────────────────────────────────
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const fetchUsers = useCallback(async () => {
    if (!authChecked) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (roleFilter)   params.set("role",   roleFilter.toLowerCase());
      if (statusFilter) params.set("status", statusFilter);
      if (search.trim()) params.set("search", search.trim());

      const qs = params.toString();
      const res  = await apiFetch(`/api/users${qs ? `?${qs}` : ""}`);
      const json = await res.json();
      if (!json.success) {
        setError(json.message ?? "Failed to load users.");
      } else {
        setUsers(json.data);
      }
    } catch {
      setError("Network error loading users.");
    } finally {
      setLoading(false);
    }
  }, [authChecked, roleFilter, statusFilter, search]);

  // Fetch on mount and when filters change
  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

  // ── Toggle isActive ───────────────────────────────────────────────────────
  const toggleActive = async (user: UserRecord) => {
    if (user.userId === currentUserId) return; // guard — already hidden in UI

    const next = !user.isActive;

    // Optimistic update
    setUsers((prev) =>
      prev.map((u) => u.userId === user.userId ? { ...u, isActive: next } : u),
    );

    try {
      const res  = await apiFetch(`/api/users/${user.userId}`, {
        method:  "PATCH",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ isActive: next }),
      });
      const json = await res.json();
      if (!json.success) {
        // Roll back
        setUsers((prev) =>
          prev.map((u) => u.userId === user.userId ? { ...u, isActive: !next } : u),
        );
        setToastMsg(json.message ?? "Failed to update user.");
        setTimeout(() => setToastMsg(null), 3500);
      }
    } catch {
      // Roll back
      setUsers((prev) =>
        prev.map((u) => u.userId === user.userId ? { ...u, isActive: !next } : u),
      );
      setToastMsg("Network error. Change was not saved.");
      setTimeout(() => setToastMsg(null), 3500);
    }
  };

  if (!authChecked) return null;

  // Counts for the summary strip
  const total    = users.length;
  const active   = users.filter((u) => u.isActive).length;
  const inactive = total - active;

  return (
    <div className="space-y-5">

      {/* Page header */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-[#EEF5FF] flex items-center justify-center">
          <Users size={18} className="text-[#3B96FF]" />
        </div>
        <div>
          <h1 className="text-[18px] font-bold text-gray-950">User Management</h1>
          <p className="text-[12px] text-gray-400 mt-0.5">
            View and manage all registered accounts
          </p>
        </div>
      </div>

      {/* Toast error */}
      {toastMsg && (
        <div className="flex items-center gap-2 p-3.5 rounded-xl
                        bg-red-50 border border-red-100">
          <AlertCircle size={14} className="text-red-500 shrink-0" />
          <span className="text-[12px] text-red-600">{toastMsg}</span>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-gray-100
                      shadow-[0_4px_24px_rgba(0,0,0,0.01)] p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">

          {/* Search */}
          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2
                                         text-gray-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search name or email…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-2 text-[13px] border border-gray-200
                         rounded-xl bg-white text-gray-700 placeholder-gray-300
                         focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30
                         focus:border-[#3B96FF]"
            />
          </div>

          {/* Role filter */}
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="w-full px-3 py-2 text-[13px] border border-gray-200
                       rounded-xl bg-white text-gray-700
                       focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30
                       focus:border-[#3B96FF]"
          >
            <option value="">All Roles</option>
            <option value="ADMIN">Admin</option>
            <option value="FACULTY">Faculty</option>
            <option value="STUDENT">Student</option>
          </select>

          {/* Status filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 text-[13px] border border-gray-200
                       rounded-xl bg-white text-gray-700
                       focus:outline-none focus:ring-2 focus:ring-[#3B96FF]/30
                       focus:border-[#3B96FF]"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>

      {/* Summary strip */}
      {!loading && !error && users.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: "Total",    value: total,    bg: "bg-gray-50",    text: "text-gray-700" },
            { label: "Active",   value: active,   bg: "bg-emerald-50", text: "text-emerald-700" },
            { label: "Inactive", value: inactive, bg: "bg-red-50",     text: "text-red-600" },
          ].map(({ label, value, bg, text }) => (
            <div key={label}
              className="bg-white rounded-xl border border-gray-100
                         shadow-[0_2px_8px_rgba(0,0,0,0.02)] px-4 py-3
                         flex items-center justify-between">
              <span className="text-[12px] font-semibold text-gray-500">{label}</span>
              <span className={`text-[15px] font-bold px-2 py-0.5 rounded-full ${bg} ${text}`}>
                {value}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Table / states */}
      <div className="bg-white rounded-2xl border border-gray-100
                      shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center h-40 text-gray-400">
            <Loader2 size={18} className="animate-spin mr-2" />
            <span className="text-[13px]">Loading users…</span>
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="flex items-center gap-2 p-6 text-red-500">
            <AlertCircle size={15} />
            <span className="text-[13px]">{error}</span>
          </div>
        )}

        {/* Empty */}
        {!loading && !error && users.length === 0 && (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <div className="w-12 h-12 rounded-2xl bg-gray-50 border border-gray-100
                            flex items-center justify-center mb-3">
              <Users size={22} className="text-gray-300" />
            </div>
            <p className="text-[13px] font-semibold text-gray-400">No users found</p>
            <p className="text-[11px] text-gray-300 mt-1">
              Try adjusting your search or filters.
            </p>
          </div>
        )}

        {/* Table */}
        {!loading && !error && users.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-50">
                  <th className="text-left px-5 py-3 text-[10px] font-bold
                                 text-gray-400 uppercase tracking-wide">
                    Name
                  </th>
                  <th className="text-left px-5 py-3 text-[10px] font-bold
                                 text-gray-400 uppercase tracking-wide">
                    Email
                  </th>
                  <th className="text-left px-5 py-3 text-[10px] font-bold
                                 text-gray-400 uppercase tracking-wide">
                    Role
                  </th>
                  <th className="text-left px-5 py-3 text-[10px] font-bold
                                 text-gray-400 uppercase tracking-wide">
                    Status
                  </th>
                  <th className="text-left px-5 py-3 text-[10px] font-bold
                                 text-gray-400 uppercase tracking-wide">
                    Registered
                  </th>
                  <th className="text-left px-5 py-3 text-[10px] font-bold
                                 text-gray-400 uppercase tracking-wide">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {users.map((user) => {
                  const isSelf = user.userId === currentUserId;
                  return (
                    <tr key={user.userId}
                      className="hover:bg-gray-50/60 transition-colors">
                      <td className="px-5 py-3">
                        <p className="text-[13px] font-semibold text-gray-800">
                          {user.name}
                          {isSelf && (
                            <span className="ml-1.5 text-[10px] font-bold
                                             text-[#3B96FF] bg-[#EEF5FF]
                                             px-1.5 py-0.5 rounded-full">
                              You
                            </span>
                          )}
                        </p>
                      </td>
                      <td className="px-5 py-3">
                        <p className="text-[12px] text-gray-500">{user.email}</p>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex flex-col items-start gap-1">
                          <RoleBadge role={user.role} />
                          {user.role === "FACULTY" && user.facultyType && (
                            <span className="text-[10px] font-semibold text-gray-400 pl-0.5">
                              ({user.facultyType})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center gap-1
                                          text-[11px] font-semibold
                                          ${user.isActive
                                            ? "text-emerald-600"
                                            : "text-red-500"}`}>
                          {user.isActive
                            ? <><CheckCircle2 size={12} /> Active</>
                            : <><XCircle size={12} /> Inactive</>}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <p className="text-[12px] text-gray-400">
                          {new Date(user.createdAt).toLocaleDateString(undefined, {
                            year: "numeric", month: "short", day: "numeric",
                          })}
                        </p>
                      </td>
                      <td className="px-5 py-3">
                        {isSelf ? (
                          <span className="text-[11px] text-gray-300">—</span>
                        ) : (
                          <button
                            onClick={() => toggleActive(user)}
                            className={`text-[11px] font-semibold px-3 py-1.5
                                        rounded-lg border transition-colors
                                        ${user.isActive
                                          ? "border-red-200 text-red-600 hover:bg-red-50"
                                          : "border-emerald-200 text-emerald-600 hover:bg-emerald-50"}`}
                          >
                            {user.isActive ? "Deactivate" : "Activate"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}