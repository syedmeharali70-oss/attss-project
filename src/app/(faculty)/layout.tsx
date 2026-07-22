/**
 * src/app/(faculty)/layout.tsx
 *
 * Layout for the (faculty) route group.
 * Applies the shared DashboardLayout (sidebar + header) to every page
 * under /faculty/*, giving faculty users the same persistent shell as
 * admin users get from the (dashboard) route group.
 *
 * This is a Server Component — it imports the DashboardLayout Client
 * Component and passes children through, which is the standard Next.js
 * App Router pattern for shared layouts across route groups.
 */

import DashboardLayout from "@/app/(dashboard)/layout";

export default function FacultyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <DashboardLayout>{children}</DashboardLayout>;
}