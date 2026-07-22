"use client";

/**
 * src/app/(dashboard)/page.tsx
 *
 * Dashboard Overview — the first page seen after login.
 *
 * This file is intentionally thin: it owns only state, the single fetch
 * call, and layout. All data logic lives in src/lib/dashboard/dashboardApi.ts
 * and all UI sections live in src/components/dashboard/.
 */

import React, { useState, useEffect, useCallback } from "react";
import { useRouter }                               from "next/navigation";
import { AlertCircle }                             from "lucide-react";

import DashboardOverviewHeader     from "@/components/dashboard/DashboardOverviewHeader";
import DashboardKpiGrid            from "@/components/dashboard/DashboardKpiGrid";
import DashboardSchedulerStatus    from "@/components/dashboard/DashboardSchedulerStatus";
import DashboardActivityAndActions from "@/components/dashboard/DashboardActivityAndActions";
import {
  fetchDashboardData,
}                                  from "@/lib/dashboard/dashboardApi";
import type { DashboardData }      from "@/lib/dashboard/types";
import { getHomeRoute }            from "@/lib/auth/homeRoutes";

// ── Page ──────────────────────────────────────────────────────────────────────

export default function DashboardOverviewPage() {
  const router = useRouter();

  const [userName,   setUserName]   = useState("Administrator");
  const [data,       setData]       = useState<DashboardData | null>(null);
  const [loading,    setLoading]    = useState(true);
  const [loadError,  setLoadError]  = useState(false);
  // Prevents rendering the page content until the client-side role check passes.
  // Middleware is the primary guard; this is belt-and-suspenders.
  const [authChecked, setAuthChecked] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const result = await fetchDashboardData();
      setData(result);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Client-side RBAC guard — mirrors the middleware check.
    // Uses getHomeRoute so the redirect destination stays in sync with
    // the centralized role→home mapping in src/lib/auth/homeRoutes.ts.
    const role = localStorage.getItem("role")?.toUpperCase();
    if (role !== "ADMIN") {
      router.replace(getHomeRoute(role));
      return;
    }

    const stored = localStorage.getItem("name");
    if (stored) setUserName(stored);
    setAuthChecked(true);
    void load();
  }, [load, router]);

  // ── Derived values ─────────────────────────────────────────────────────────

  const runningSessions = data?.sessions.filter((s) => s.status === "running") ?? [];
  const activeTerm      = data?.sessions.find((s) => s.term?.isCurrent)?.term ?? null;
  const latestPublished = data?.published[0] ?? null;

  // ── Render ─────────────────────────────────────────────────────────────────

  // Render nothing while the role check runs (< 1 paint frame for local reads).
  // This prevents admin data from flashing briefly to non-admin users.
  if (!authChecked) return null;

  return (
    <div className="min-h-screen bg-[#F8FAFF] p-5 md:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Welcome greeting, live scheduler badge, active term, latest published */}
        <DashboardOverviewHeader
          userName={userName}
          loading={loading}
          runningSessions={runningSessions}
          activeTerm={activeTerm}
          latestPublished={latestPublished}
        />

        {/* KPI summary grid */}
        <DashboardKpiGrid data={data} loading={loading} />

        {/* Live scheduler status */}
        <DashboardSchedulerStatus
          sessions={data?.sessions ?? []}
          loading={loading}
        />

        {/* Recent activity + quick actions */}
        <DashboardActivityAndActions
          recentActivity={data?.recentActivity ?? []}
          loading={loading}
        />

        {/* Global error — only when fetchDashboardData itself throws */}
        {!loading && loadError && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl
                          bg-amber-50 border border-amber-100">
            <AlertCircle size={15} className="text-amber-500 shrink-0 mt-0.5" />
            <p className="text-[12px] text-amber-700">
              Dashboard data could not be loaded. Check your connection or
              contact your system administrator.
            </p>
          </div>
        )}

      </div>
    </div>
  );
}