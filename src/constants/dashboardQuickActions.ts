/**
 * src/constants/dashboardQuickActions.ts
 *
 * Static configuration for the Quick Actions panel on the Dashboard Overview.
 * Extracted from DashboardActivityAndActions so the list can be updated in
 * one place without touching any component file.
 */

import type { ElementType } from "react";
import {
  BookOpen,
  Users,
  DoorOpen,
  Calendar,
  BarChart2,
  ShieldCheck,
  Plus,
} from "lucide-react";

export interface QuickAction {
  readonly label:       string;
  readonly description: string;
  readonly href:        string;
  readonly icon:        ElementType;
  readonly iconBg:      string;
  readonly iconColor:   string;
}

export const DASHBOARD_QUICK_ACTIONS: readonly QuickAction[] = [
  {
    label:       "New Session",
    description: "Run timetable generation",
    href:        "/scheduling-sessions",
    icon:        Plus,
    iconBg:      "bg-[#EEF5FF]",
    iconColor:   "text-[#3B96FF]",
  },
  {
    label:       "View Timetable",
    description: "Browse published timetables",
    href:        "/timetable-result",
    icon:        Calendar,
    iconBg:      "bg-emerald-50",
    iconColor:   "text-emerald-600",
  },
  {
    label:       "Manage Faculty",
    description: "Add or update faculty",
    href:        "/faculty",
    icon:        Users,
    iconBg:      "bg-purple-50",
    iconColor:   "text-purple-600",
  },
  {
    label:       "Manage Rooms",
    description: "Configure classrooms",
    href:        "/rooms",
    icon:        DoorOpen,
    iconBg:      "bg-amber-50",
    iconColor:   "text-amber-600",
  },
  {
    label:       "Manage Courses",
    description: "Define courses and rules",
    href:        "/courses",
    icon:        BookOpen,
    iconBg:      "bg-rose-50",
    iconColor:   "text-rose-600",
  },
  {
    label:       "Analytics",
    description: "Scheduler performance",
    href:        "/analytics",
    icon:        BarChart2,
    iconBg:      "bg-teal-50",
    iconColor:   "text-teal-600",
  },
  {
    label:       "Audit Log",
    description: "Full activity history",
    href:        "/audit-log",
    icon:        ShieldCheck,
    iconBg:      "bg-gray-100",
    iconColor:   "text-gray-600",
  },
] as const;