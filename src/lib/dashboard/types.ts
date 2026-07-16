/**
 * src/lib/dashboard/types.ts
 *
 * Shared TypeScript types for the Dashboard Overview feature.
 * Consumed by dashboardApi.ts, dashboardHelpers.ts, and all dashboard components.
 *
 * Kept in a dedicated file so types can be imported without pulling in
 * fetch logic or React, keeping each module's dependency surface minimal.
 */

export interface DashboardSession {
  sessionId:    number;
  status:       "pending" | "running" | "completed" | "failed" | "published";
  algorithm:    string;
  fitnessScore: number | null;
  createdAt:    string;
  term?:        { termId: number; label: string; isCurrent: boolean };
}

export interface DashboardPublishedTimetable {
  publishId:       number;
  sessionId:       number;
  termLabel:       string;
  publishedAt:     string;
  publishedByName: string;
  hardViolations:  number;
  softViolations:  number;
  fitnessScore:    number | null;
}

export interface DashboardAuditItem {
  logId:       number;
  entityType:  string;
  entityId:    number;
  action:      string;
  performedAt: string;
  performedBy: { userId: number; name: string };
}

export interface DashboardData {
  courseCount:    number | null;
  facultyCount:   number | null;
  roomCount:      number | null;
  sectionCount:   number | null;
  sessions:       DashboardSession[];
  published:      DashboardPublishedTimetable[];
  recentActivity: DashboardAuditItem[];
}