"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import AppSidebar from "@/components/layout/AppSidebar";
import UserMenu   from "@/components/layout/UserMenu";
import { apiFetch }  from "@/lib/apiFetch";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router   = useRouter();
  const pathname = usePathname();
  const [loading,   setLoading]   = useState(true);
  const [userRole,  setUserRole]  = useState<string | null>(null);
  const [userName,  setUserName]  = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  useEffect(() => {
    // Phase 2 Step 6: replace localStorage.token check with a server-verified
    // session check via /api/auth/me. The HttpOnly cookie is sent automatically
    // by apiFetch (credentials:"include"). A 401 response means the cookie is
    // absent or expired — redirect to login. On success, role and name are
    // written to localStorage as a display cache for the header badge and sidebar.
    //
    // cancelled flag: prevents setState calls if pathname changes before the
    // fetch resolves (rapid navigation) or if the layout unmounts (redirect
    // to /login). The fetch itself completes in the background; only the
    // .then() callbacks are suppressed.
    let cancelled = false;

    apiFetch("/api/auth/me")
      .then((res) => {
        if (cancelled) return null;
        if (!res.ok) {
          router.replace("/login");
          return null;
        }
        return res.json() as Promise<{ success: boolean; user: { id: number; name: string; email: string; role: string } }>;
      })
      .then((data) => {
        if (cancelled || !data) return;

        const role  = data.user.role;
        const name  = data.user.name;
        const email = data.user.email;

        // Write to localStorage so AppSidebar and header can read synchronously
        // on subsequent renders without an extra network round-trip.
        localStorage.setItem("role", role);
        if (name)  localStorage.setItem("name", name);
        if (email) localStorage.setItem("email", email);

        setUserRole(role);
        setUserName(name ?? null);
        setUserEmail(email ?? null);

        // Admin-only path guard — kept because middleware only covers
        // /dashboard, /faculty/dashboard, /student/dashboard.
        // The admin CRUD pages (/courses, /rooms, /sections, etc.) are NOT
        // in the middleware matcher and depend on this client-side guard.
        const adminOnlyPaths = [
          "/register", "/departments", "/programs", "/curricula", "/courses",
          "/curriculum-courses", "/faculty", "/faculty-course-expertise",
          "/buildings", "/rooms", "/sections", "/course-session-rules",
          "/academic-terms", "/time-slots", "/faculty-availability",
          "/faculty-workload",
          "/course-prerequisites", "/scheduling-sessions",
          "/soft-constraint-configs", "/section-course-assignments",
          "/timetable-result", "/published-timetables",
        ];

        if (adminOnlyPaths.includes(pathname) && role !== "ADMIN") {
          router.replace("/dashboard");
          return;
        }

        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) router.replace("/login");
      });

    return () => { cancelled = true; };
  }, [router, pathname]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#E6F2FF]">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-[#3B96FF]"></div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[#F4F9FF] font-sans">

      <AppSidebar role={userRole} />

      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        <header className="h-16 shrink-0 bg-white border-b border-gray-100 flex items-center justify-end px-8 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
          <UserMenu name={userName} email={userEmail} role={userRole} />
        </header>

        <main className="flex-1 min-h-0 overflow-y-auto p-10">
          {children}
        </main>
      </div>
    </div>
  );
}