/**
 * src/lib/nav/sidebarNavConfig.ts
 *
 * Single source of truth for sidebar navigation — nav items, grouping labels,
 * and icon references — all co-located so AppSidebar is purely presentational.
 *
 * Icons are direct Lucide component references, eliminating the need for a
 * string-keyed ICON_MAP in the sidebar component.
 *
 * Section labels ("Data Management", "User Management") live here, not in
 * AppSidebar, so changing a group boundary requires editing only this file.
 */

import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard, BrainCircuit, TableProperties, BookMarked,
  BarChart2, ShieldCheck, Landmark, GraduationCap, ListChecks,
  BookOpen, GitMerge, CalendarCog, CalendarDays, Users,
  BadgeCheck, CalendarCheck, Building, DoorOpen, Layers,
  SlidersHorizontal, Clock, UserPlus, Calendar, User,
  FileBarChart, Briefcase,
} from "lucide-react";
import type { AppRole } from "@/lib/auth/homeRoutes";

// ── Nav item type ─────────────────────────────────────────────────────────────

export interface NavItem {
  readonly label:    string;
  readonly href:     string;
  readonly icon:     LucideIcon;        // direct Lucide component — no ICON_MAP needed
  readonly section?: string;            // group label printed above this item
}

// ── ADMIN nav — all 24 pages confirmed in tree.txt ───────────────────────────

const ADMIN_NAV: readonly NavItem[] = [
  // Core operations
  { label: "Overview",             href: "/dashboard",                  icon: LayoutDashboard },
  { label: "Scheduling Sessions",  href: "/scheduling-sessions",        icon: BrainCircuit    },
  { label: "Timetable Results",    href: "/timetable-result",           icon: TableProperties  },
  { label: "Published Timetables", href: "/published-timetables",       icon: BookMarked      },
  { label: "Analytics",            href: "/analytics",                  icon: BarChart2       },
  { label: "Reports",              href: "/reports",                    icon: FileBarChart    },
  { label: "Audit Log",            href: "/audit-log",                  icon: ShieldCheck     },
  // Data management — section label on first item
  { label: "Departments",          href: "/departments",                icon: Landmark,       section: "Data Management" },
  { label: "Programs",             href: "/programs",                   icon: GraduationCap   },
  { label: "Curricula",            href: "/curricula",                  icon: ListChecks      },
  { label: "Curriculum Courses",   href: "/curriculum-courses",         icon: BookMarked      },
  { label: "Courses",              href: "/courses",                    icon: BookOpen        },
  { label: "Prerequisites",        href: "/course-prerequisites",       icon: GitMerge        },
  { label: "Session Rules",        href: "/course-session-rules",       icon: CalendarCog     },
  { label: "Academic Terms",       href: "/academic-terms",             icon: CalendarDays    },
  { label: "Faculty",              href: "/faculty",                    icon: Users           },
  { label: "Faculty Expertise",    href: "/faculty-course-expertise",   icon: BadgeCheck      },
  { label: "Availability",         href: "/faculty-availability",       icon: CalendarCheck   },
  { label: "Faculty Workload",     href: "/faculty-workload",           icon: Briefcase       },
  { label: "Buildings",            href: "/buildings",                  icon: Building        },
  { label: "Rooms",                href: "/rooms",                      icon: DoorOpen        },
  { label: "Sections",             href: "/sections",                   icon: Layers          },
  { label: "Course Assignments",   href: "/section-course-assignments", icon: BookOpen        },
 // { label: "Constraint Config",    href: "/soft-constraint-configs",    icon: SlidersHorizontal },
  { label: "Time Slots",           href: "/time-slots",                 icon: Clock           },
  // User management — section label on first item
  { label: "Register User",        href: "/register",                   icon: UserPlus,       section: "User Management" },
  { label: "Manage Users",         href: "/users",                      icon: Users,          section: "User Management" },
] as const;

// ── FACULTY nav ───────────────────────────────────────────────────────────────

const FACULTY_NAV: readonly NavItem[] = [
  { label: "Dashboard",    href: "/faculty/dashboard",    icon: LayoutDashboard },
  { label: "My Timetable", href: "/timetable",            icon: Calendar        },
  { label: "Availability", href: "/faculty/availability", icon: CalendarCheck   },
  { label: "Profile",      href: "/faculty/profile",      icon: User            },
] as const;

// ── STUDENT nav ───────────────────────────────────────────────────────────────

const STUDENT_NAV: readonly NavItem[] = [
  { label: "Dashboard",    href: "/student/dashboard", icon: LayoutDashboard },
  { label: "My Timetable", href: "/timetable",         icon: Calendar        },
//  { label: "Profile",      href: "/student/profile",   icon: User            },
] as const;

// ── Role map ──────────────────────────────────────────────────────────────────

const NAV_BY_ROLE: Record<AppRole, readonly NavItem[]> = {
  ADMIN:   ADMIN_NAV,
  FACULTY: FACULTY_NAV,
  STUDENT: STUDENT_NAV,
};

export function getNavItems(role: string | null | undefined): readonly NavItem[] {
  if (!role) return [];
  return NAV_BY_ROLE[role.toUpperCase() as AppRole] ?? [];
}