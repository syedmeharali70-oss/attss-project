"use client";

/**
 * src/components/layout/AppSidebar.tsx
 *
 * Purely presentational sidebar. Receives `role` from DashboardLayout
 * (the single source of truth for the authenticated role) and renders
 * the correct nav items, section labels, active-link highlighting, and
 * the logout button.
 *
 * No auth logic, no RBAC, no localStorage reads, no icon mapping,
 * no section grouping knowledge — all of that lives in sidebarNavConfig.ts
 * or in the parent layout.
 */

import React                          from "react";
import Link                           from "next/link";
import { usePathname, useRouter }     from "next/navigation";
import { LogOut }                     from "lucide-react";
import { getNavItems }                from "@/lib/nav/sidebarNavConfig";
import { getHomeRoute }               from "@/lib/auth/homeRoutes";
import { performLogout }              from "@/lib/auth/logout";

interface Props {
  role: string | null;
}

export default function AppSidebar({ role }: Props) {
  const pathname = usePathname();
  const router   = useRouter();

  const navItems = getNavItems(role);

  return (
    <aside className="w-64 h-full shrink-0 bg-white border-r border-gray-100 flex flex-col p-6 shadow-[4px_0_24px_rgba(0,0,0,0.02)]">

      {/* Logo block — pinned, never scrolls */}
      <div className="shrink-0 flex items-center gap-3 mb-10 px-2">
        <Link href={getHomeRoute(role)} className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-[#3B96FF] flex items-center justify-center text-white font-bold text-sm shadow-[0_4px_12px_rgba(59,150,255,0.2)]">
            AU
          </div>
          <div>
            <h3 className="text-[14px] font-bold text-gray-950 leading-tight">AUTTSS</h3>
            <p className="text-[11px] text-gray-400 font-medium">Portal Panel</p>
          </div>
        </Link>
      </div>

      {/* Nav items — the only part of the sidebar that scrolls internally.
          min-h-0 is required here: as a flex-col child with overflow-y-auto,
          its default min-height:auto would otherwise let a long nav list
          grow the sidebar past the viewport instead of scrolling within it. */}
      <nav className="flex-1 min-h-0 overflow-y-auto space-y-1.5 no-scrollbar">
        {navItems.map((item) => {
          const Icon     = item.icon;
          const isActive = pathname === item.href ||
                           (item.href !== "/" && pathname.startsWith(item.href + "/"));
          return (
            <React.Fragment key={item.href}>
              {item.section && (
                <p className="pt-3 pb-1 px-4 text-[10px] font-bold text-gray-300 uppercase tracking-widest">
                  {item.section}
                </p>
              )}
              <Link
                href={item.href}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl text-[14px] font-semibold transition-all ${
                  isActive
                    ? "bg-[#E6F2FF] text-[#3B96FF]"
                    : "text-gray-400 hover:bg-gray-50 hover:text-gray-700"
                }`}
              >
                <Icon size={18} className={isActive ? "text-[#3B96FF]" : "text-gray-400"} />
                {item.label}
              </Link>
            </React.Fragment>
          );
        })}
      </nav>

      {/* Scoped to this component — hides the scrollbar visually across
          browser engines (Chrome/Safari/Edge via ::-webkit-scrollbar,
          Firefox via scrollbar-width, older Edge/IE via -ms-overflow-style)
          while overflow-y-auto above keeps scrolling fully functional via
          wheel, trackpad, touch, and keyboard — nothing about scroll
          behavior itself changes, only the visible track/thumb. */}
      <style jsx>{`
        .no-scrollbar {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
        .no-scrollbar::-webkit-scrollbar {
          display: none;
        }
      `}</style>

      {/* Logout — pinned, never scrolls */}
      <button
        onClick={() => performLogout(router)}
        className="shrink-0 flex items-center gap-3 px-4 py-3 mt-4 rounded-xl text-[14px] font-semibold text-red-400 hover:bg-red-50 hover:text-red-600 transition-all w-full"
      >
        <LogOut size={18} />
        <span>Logout</span>
      </button>
    </aside>
  );
}