"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import AppSidebar from "@/components/layout/AppSidebar";
import { apiFetch }  from "@/lib/apiFetch";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router   = useRouter();
  const pathname = usePathname();
  const [loading,  setLoading]  = useState(true);
  const [userRole, setUserRole] = useState<string | null>(null);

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

        const role = data.user.role;
        const name = data.user.name;

        // Write to localStorage so AppSidebar and header can read synchronously
        // on subsequent renders without an extra network round-trip.
        localStorage.setItem("role", role);
        if (name) localStorage.setItem("name", name);

        setUserRole(role);

        // Admin-only path guard — kept because middleware only covers
        // /dashboard, /faculty/dashboard, /student/dashboard.
        // The admin CRUD pages (/courses, /rooms, /sections, etc.) are NOT
        // in the middleware matcher and depend on this client-side guard.
        const adminOnlyPaths = [
          "/register", "/departments", "/programs", "/curricula", "/courses",
          "/curriculum-courses", "/faculty", "/faculty-course-expertise",
          "/buildings", "/rooms", "/sections", "/course-session-rules",
          "/academic-terms", "/time-slots", "/faculty-availability",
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
    <div className="flex h-screen bg-[#F4F9FF] font-sans">

      <AppSidebar role={userRole} />

      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="h-16 bg-white border-b border-gray-100 flex items-center justify-end px-8 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-bold text-gray-700 tracking-wide bg-gray-50 px-3 py-1 rounded-full border border-gray-100">
              {userRole ? userRole : "Loading..."} Account
            </span>
            <div className={`w-2 h-2 rounded-full ${userRole === 'ADMIN' ? 'bg-red-500' : userRole === 'FACULTY' ? 'bg-amber-500' : 'bg-green-500'}`}></div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-10">
          {children}
        </main>
      </div>
    </div>
  );
}