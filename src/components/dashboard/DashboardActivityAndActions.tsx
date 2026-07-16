"use client";

/**
 * src/components/dashboard/DashboardActivityAndActions.tsx
 *
 * Two-panel widget for the Dashboard Overview page:
 *   Left  — Recent Activity: last 5 events from /api/audit-log, using the
 *            ACTION_STYLES / ACTION_LABELS constants exported from AuditLogTable
 *            so badge colours are identical to the full Audit Log page.
 *   Right — Quick Actions: navigation shortcuts to the most-used admin pages.
 *
 * The two panels share a two-column grid on desktop and stack on mobile.
 */

import React from "react";
import Link  from "next/link";
import {
  ClipboardList,
  Zap,
  ArrowRight,
} from "lucide-react";
import {
  ACTION_STYLES,
  ACTION_LABELS,
} from "@/components/audit-log/AuditLogTable";
import { formatRelativeTime }                              from "@/lib/dashboard/dashboardHelpers";
import type { DashboardAuditItem }                         from "@/lib/dashboard/types";
import {
  DASHBOARD_QUICK_ACTIONS,
  type QuickAction,
}                                                          from "@/constants/dashboardQuickActions";

// ── Quick action config ───────────────────────────────────────────────────────

// ── Shared panel shell ────────────────────────────────────────────────────────

function Panel({
  title,
  icon: Icon,
  iconBg,
  iconColor,
  action,
  children,
}: {
  title:     string;
  icon:      React.ElementType;
  iconBg:    string;
  iconColor: string;
  action?:   React.ReactNode;
  children:  React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-100
                    shadow-[0_2px_8px_rgba(0,0,0,0.02)] flex flex-col">
      <div className="flex items-center justify-between px-5 pt-4 pb-3
                      border-b border-gray-50 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${iconBg}`}>
            <Icon size={14} className={iconColor} />
          </div>
          <h2 className="text-[13px] font-bold text-gray-800">{title}</h2>
        </div>
        {action}
      </div>
      <div className="p-5 flex-1">{children}</div>
    </div>
  );
}

// ── Activity item ─────────────────────────────────────────────────────────────

function ActivityItem({ item }: { item: DashboardAuditItem }) {
  const style = ACTION_STYLES[item.action] ?? "bg-gray-100 text-gray-600 border-gray-200";
  const label = ACTION_LABELS[item.action] ?? item.action;

  return (
    <div className="flex items-start gap-2.5">
      <span
        className={`inline-flex items-center px-1.5 py-0.5 rounded-md border
                    text-[10px] font-semibold shrink-0 mt-0.5 ${style}`}
      >
        {label}
      </span>
      <div className="min-w-0">
        <p className="text-[12px] text-gray-700 leading-snug">
          <span className="font-medium">{item.performedBy.name}</span>
          {" on "}
          <span className="text-gray-500">
            {item.entityType.replace(/_/g, " ")} #{item.entityId}
          </span>
        </p>
        <p className="text-[10px] text-gray-400 mt-0.5">
          {formatRelativeTime(item.performedAt)}
        </p>
      </div>
    </div>
  );
}

// ── Quick action tile ─────────────────────────────────────────────────────────

function QuickActionTile({
  action,
}: {
  action: QuickAction;
}) {
  const Icon = action.icon;
  return (
    <Link
      href={action.href}
      className="flex items-center gap-2.5 p-2.5 rounded-xl border border-gray-100
                 hover:border-[#3B96FF]/20 hover:bg-[#F8FAFF] transition-all group"
    >
      <div
        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0
                    ${action.iconBg} group-hover:scale-105 transition-transform`}
      >
        <Icon size={15} className={action.iconColor} />
      </div>
      <div className="min-w-0">
        <p className="text-[12px] font-semibold text-gray-800
                      group-hover:text-[#3B96FF] transition-colors truncate">
          {action.label}
        </p>
        <p className="text-[10px] text-gray-400 truncate hidden sm:block">
          {action.description}
        </p>
      </div>
    </Link>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

interface Props {
  recentActivity: DashboardAuditItem[];
  loading:        boolean;
}

export default function DashboardActivityAndActions({ recentActivity, loading }: Props) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

      {/* Recent Activity */}
      <Panel
        title="Recent Activity"
        icon={ClipboardList}
        iconBg="bg-gray-100"
        iconColor="text-gray-600"
        action={
          <Link
            href="/audit-log"
            className="text-[11px] font-semibold text-[#3B96FF] hover:underline
                       flex items-center gap-1"
          >
            Full log <ArrowRight size={11} />
          </Link>
        }
      >
        {loading ? (
          <div className="space-y-3 animate-pulse">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-start gap-3">
                <div className="h-5 w-16 bg-gray-100 rounded shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3 bg-gray-100 rounded w-full" />
                  <div className="h-2.5 bg-gray-100 rounded w-20" />
                </div>
              </div>
            ))}
          </div>
        ) : recentActivity.length === 0 ? (
          <p className="text-[12px] text-gray-400 text-center py-4">
            No audit events recorded yet.
          </p>
        ) : (
          <div className="space-y-3">
            {recentActivity.map((item) => (
              <ActivityItem key={item.logId} item={item} />
            ))}
          </div>
        )}
      </Panel>

      {/* Quick Actions */}
      <Panel
        title="Quick Actions"
        icon={Zap}
        iconBg="bg-amber-50"
        iconColor="text-amber-600"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {DASHBOARD_QUICK_ACTIONS.map((action) => (
            <QuickActionTile key={action.href} action={action} />
          ))}
        </div>
      </Panel>

    </div>
  );
}