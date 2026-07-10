"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { 
  LayoutDashboard, 
  BookOpen, 
  Calendar, 
  LogOut, 
  UserPlus,
  UserCheck,
  DoorOpen,
  Users,
  Layers,
  Landmark,
  BookMarked,
  GraduationCap,
  ListChecks,
  BadgeCheck,
  CalendarCog,
  CalendarDays,
  Clock,
  CalendarCheck,
  GitMerge,
  BrainCircuit,
  SlidersHorizontal,
  TableProperties 
} from "lucide-react";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [loading, setLoading] = useState(true);
  const [userRole, setUserRole] = useState<string | null>(null);

  // 📄 Define menu items with explicit FLAT URL roles definitions
  const allMenuItems = [
    { name: "Overview", href: "/dashboard", icon: LayoutDashboard, roles: ["ADMIN", "FACULTY", "STUDENT"] },
    { name: "Departments", href: "/departments", icon: Landmark, roles: ["ADMIN"] },
    { name: "Programs", href: "/programs", icon: BookMarked, roles: ["ADMIN"] },
    { name: "Curricula", href: "/curricula", icon: GraduationCap, roles: ["ADMIN"] },
    { name: "Courses", href: "/courses", icon: BookOpen, roles: ["ADMIN"] },
    { name: "Curriculum Courses", href: "/curriculum-courses", icon: ListChecks, roles: ["ADMIN"] },  
    { name: "Faculty Management", href: "/faculty", icon: Users, roles: ["ADMIN"] },
    { name: "Faculty Expertise", href: "/faculty-course-expertise", icon: BadgeCheck, roles: ["ADMIN"] },
    { name: "Buildings Management", href: "/buildings", icon: Landmark, roles: ["ADMIN"] }, // 🛠️ ADDED: Buildings configuration node
    { name: "Rooms Management", href: "/rooms", icon: DoorOpen, roles: ["ADMIN"] },
    { name: "Sections", href: "/sections", icon: Layers, roles: ["ADMIN"] },
    { name: "Session Rules", href: "/course-session-rules", icon: CalendarCog, roles: ["ADMIN"] }, 
    { name: "Academic Terms", href: "/academic-terms", icon: CalendarDays, roles: ["ADMIN"] },
    { name: "Time Slots", href: "/time-slots", icon: Clock, roles: ["ADMIN"] }, 
    { name: "Faculty Availability", href: "/faculty-availability", icon: CalendarCheck, roles: ["ADMIN"] },
    { name: "Prerequisites", href: "/course-prerequisites", icon: GitMerge, roles: ["ADMIN"] },
    { name: "Scheduling Sessions", href: "/scheduling-sessions", icon: BrainCircuit, roles: ["ADMIN"] },
    { name: "Constraint Config", href: "/soft-constraint-configs", icon: SlidersHorizontal, roles: ["ADMIN"] },
    { name: "Course Assignments", href: "/section-course-assignments", icon: BookOpen, roles: ["ADMIN"] },
    { name: "Timetable Results", href: "/timetable-result", icon: TableProperties, roles: ["ADMIN"] },
    { name: "Published Timetables", href: "/published-timetables", icon: BookMarked, roles: ["ADMIN"] },
    { name: "Register User", href: "/register", icon: UserPlus, roles: ["ADMIN"] },
    { name: "My Schedule", href: "/faculty-schedule", icon: UserCheck, roles: ["FACULTY"] },
    { name: "Timetable", href: "/timetable", icon: Calendar, roles: ["ADMIN", "STUDENT"] },
  ];

  useEffect(() => {
    const token = localStorage.getItem("token");
    const role = localStorage.getItem("role");
    
    if (!token) {
      router.replace("/login");
      return;
    }

    setUserRole(role);
    if (!role) return;

    // 🚨 1. STRICT DIRECT URL HACKING GUARD (For Admin-Only Pages)
    // Agar koi bhi direct address bar mein yeh links daale aur woh ADMIN na ho, toh block karo
    const adminOnlyPaths = ["/register", "/departments", "/programs", "/curricula", "/courses", "/curriculum-courses", "/faculty", "/faculty-course-expertise", "/buildings", "/rooms", "/sections", "/course-session-rules", "/academic-terms", "/time-slots", "/faculty-availability", "/course-prerequisites", "/scheduling-sessions", "/soft-constraint-configs", "/section-course-assignments", "/timetable-result", "/published-timetables"]; // 🛠️ UPDATED: Added /buildings path to security perimeter guard
    if (adminOnlyPaths.includes(pathname)) {
      if (role !== "ADMIN") {
        console.warn(`🚨 Security Violation! ${role} blocked from Admin path: ${pathname}`);
        router.replace("/dashboard");
        return;
      }
    }

    // 🚨 2. MENU ROLES GUARD (Cross-checking with allMenuItems)
    const currentMenuItem = allMenuItems.find(item => pathname === item.href || pathname.startsWith(item.href + "/"));
    
    if (currentMenuItem) {
      const hasAccess = currentMenuItem.roles.includes(role);
      if (!hasAccess) {
        console.warn(`🚨 Unauthorized Menu Access! Role ${role} blocked from ${pathname}`);
        router.replace("/dashboard");
        return;
      }
    }

    setLoading(false);
  }, [router, pathname]);

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    document.cookie = "token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC; SameSite=Strict";
    router.replace("/login");
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#E6F2FF]">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-[#3B96FF]"></div>
      </div>
    );
  }

  // Double protective filter for sidebar rendering
  const filteredMenu = allMenuItems.filter(item => item.roles.includes(userRole || ""));

  return (
    <div className="flex h-screen bg-[#F4F9FF] font-sans">
      {/* Sidebar */}
      <aside className="w-64 bg-white border-r border-gray-100 flex flex-col justify-between p-6 shadow-[4px_0_24px_rgba(0,0,0,0.02)]">
        <div>
          <div className="flex items-center gap-3 mb-10 px-2">
            <div className="w-10 h-10 rounded-full bg-[#3B96FF] flex items-center justify-center text-white font-bold text-sm shadow-[0_4px_12px_rgba(59,150,255,0.2)]">
              AU
            </div>
            <div>
              <h3 className="text-[14px] font-bold text-gray-950 leading-tight">AUTTSS</h3>
              <p className="text-[11px] text-gray-400 font-medium">Portal Panel</p>
            </div>
          </div>

          <nav className="space-y-1.5">
            {filteredMenu.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl text-[14px] font-semibold transition-all ${
                    isActive 
                      ? "bg-[#E6F2FF] text-[#3B96FF]" 
                      : "text-gray-400 hover:bg-gray-50 hover:text-gray-700"
                  }`}
                >
                  <Icon size={18} className={isActive ? "text-[#3B96FF]" : "text-gray-400"} />
                  {item.name}
                </Link>
              );
            })}
          </nav>
        </div>

        <button
          onClick={handleLogout}
          className="flex items-center gap-3 px-4 py-3 rounded-xl text-[14px] font-semibold text-red-400 hover:bg-red-50 hover:text-red-600 transition-all w-full mt-auto"
        >
          <LogOut size={18} />
          <span>Logout</span>
        </button>
      </aside>

      {/* Main Content Space */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <header className="h-16 bg-white border-b border-gray-100 flex items-center justify-end px-8 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-bold text-gray-700 tracking-wide bg-gray-50 px-3 py-1 rounded-full border border-gray-100">
              {userRole ? userRole : "Loading..."} Account
            </span>
            <div className={`w-2 h-2 rounded-full ${userRole === 'ADMIN' ? 'bg-red-500' : userRole === 'FACULTY' ? 'bg-amber-500' : 'bg-green-500'}`}></div>
          </div>
        </header>

        {/* Dynamic Route Children Render */}
        <main className="flex-1 overflow-y-auto p-10">
          {children}
        </main>
      </div>
    </div>
  );
}