"use client";

/**
 * src/components/dashboard/DashboardKpiGrid.tsx
 *
 * Six entity-count KPI cards for the Dashboard Overview page.
 * Reuses the existing KpiCard component from the analytics feature.
 * Shows a skeleton grid while data is loading.
 */

import React from "react";
import {
  BookOpen,
  Users,
  DoorOpen,
  LayoutGrid,
  BrainCircuit,
  CheckCircle2,
} from "lucide-react";
import KpiCard from "@/components/analytics/KpiCard";
import type { DashboardData } from "@/lib/dashboard/types";

// ── Skeleton (matches KpiCard dimensions) ────────────────────────────────────

function KpiSkeleton() {
  return (
    <div
      className="bg-white rounded-xl border border-gray-100
                 shadow-[0_2px_8px_rgba(0,0,0,0.02)] p-4 h-[88px]
                 animate-pulse"
    >
      <div className="h-2.5 w-20 bg-gray-100 rounded mb-3" />
      <div className="h-6 w-12 bg-gray-100 rounded" />
    </div>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────

interface Props {
  data:    DashboardData | null;
  loading: boolean;
}

export default function DashboardKpiGrid({ data, loading }: Props) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <KpiSkeleton key={i} />
        ))}
      </div>
    );
  }

  const runningCount = data?.sessions.filter((s) => s.status === "running").length ?? 0;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
      <KpiCard
        label="Courses"
        value={data?.courseCount ?? null}
        icon={BookOpen}
        iconBg="bg-[#EEF5FF]"
        iconColor="text-[#3B96FF]"
      />
      <KpiCard
        label="Faculty"
        value={data?.facultyCount ?? null}
        icon={Users}
        iconBg="bg-purple-50"
        iconColor="text-purple-600"
      />
      <KpiCard
        label="Rooms"
        value={data?.roomCount ?? null}
        icon={DoorOpen}
        iconBg="bg-amber-50"
        iconColor="text-amber-600"
      />
      <KpiCard
        label="Sections"
        value={data?.sectionCount ?? null}
        icon={LayoutGrid}
        iconBg="bg-rose-50"
        iconColor="text-rose-600"
      />
      <KpiCard
        label="Sessions"
        value={data?.sessions.length ?? null}
        subLabel={runningCount > 0 ? `${runningCount} running` : undefined}
        icon={BrainCircuit}
        iconBg="bg-blue-50"
        iconColor="text-blue-600"
      />
      <KpiCard
        label="Published"
        value={data?.published.length ?? null}
        icon={CheckCircle2}
        iconBg="bg-emerald-50"
        iconColor="text-emerald-600"
      />
    </div>
  );
}