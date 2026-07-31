"use client";

/**
 * src/components/layout/UserMenu.tsx
 *
 * Header user-identity dropdown. Replaces the previous plain
 * "{role} Account" badge with a clickable avatar + name + role trigger
 * that expands into a panel showing the user's avatar, name, email, and
 * role badge, followed by menu actions.
 *
 * Scope for this pass: only Logout is wired up. Profile, Change Password,
 * and Settings are deliberately NOT included — not even as disabled/stub
 * links — since their destinations don't exist yet and are being scoped
 * separately. Reuses the same performLogout() function AppSidebar's
 * logout button calls, so both places share identical logic.
 */

import React, { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, LogOut } from "lucide-react";
import { performLogout } from "@/lib/auth/logout";

interface UserMenuProps {
  name:  string | null;
  email: string | null;
  role:  string | null;
}

const ROLE_LABELS: Record<string, string> = {
  ADMIN:   "Administrator",
  FACULTY: "Faculty",
  STUDENT: "Student",
};

export default function UserMenu({ name, email, role }: UserMenuProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Click-outside-to-close
  useEffect(() => {
    if (!isOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  const displayName  = name ?? "Loading...";
  const initial      = name ? name.trim().charAt(0).toUpperCase() : "?";
  const roleLabel    = role ? (ROLE_LABELS[role] ?? role) : "";

  return (
    <div ref={containerRef} className="relative">
      <button
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center gap-3 pl-2 pr-3 py-1.5 rounded-full border border-gray-100 bg-gray-50 hover:bg-gray-100 transition-all"
      >
        <div className="w-8 h-8 rounded-full bg-purple-600 flex items-center justify-center text-white font-bold text-[13px] shrink-0">
          {initial}
        </div>
        <div className="text-left">
          <p className="text-[13px] font-bold text-gray-800 leading-tight">{displayName}</p>
          <p className="text-[11px] text-gray-400 font-medium leading-tight">{roleLabel}</p>
        </div>
        <ChevronDown
          size={15}
          className={`text-gray-400 transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-64 bg-white rounded-2xl border border-gray-100 shadow-[0_8px_32px_rgba(0,0,0,0.08)] overflow-hidden z-50">

          {/* User info header */}
          <div className="flex items-center gap-3 px-4 py-4 border-b border-gray-50">
            <div className="w-10 h-10 rounded-full bg-purple-600 flex items-center justify-center text-white font-bold text-[14px] shrink-0">
              {initial}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-bold text-gray-950 truncate">{displayName}</p>
              <p className="text-[11px] text-gray-400 font-medium truncate">{email ?? ""}</p>
            </div>
            {roleLabel && (
              <span className="text-[10px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full shrink-0">
                {roleLabel}
              </span>
            )}
          </div>

          {/* Actions — only Logout for this pass */}
          <div className="p-1.5">
            <button
              onClick={() => performLogout(router)}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-red-50 transition-all"
            >
              <LogOut size={16} className="text-red-500 shrink-0" />
              <div>
                <p className="text-[13px] font-bold text-red-600 leading-tight">Logout</p>
                <p className="text-[11px] text-gray-400 font-medium leading-tight">Sign out</p>
              </div>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}