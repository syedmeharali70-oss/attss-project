"use client";

/**
 * src/app/(faculty)/faculty/profile/page.tsx
 *
 * Faculty Profile — displays the authenticated faculty member's account
 * information as returned by /api/auth/me.
 *
 * Data source: /api/auth/me only. No additional API calls.
 * Auth pattern: matches faculty_dashboard_page.tsx exactly.
 * RBAC: FACULTY + ADMIN. Middleware is the primary enforcer.
 */

import React, { useEffect, useState } from "react";
import { useRouter }    from "next/navigation";
import { User, Mail, ShieldCheck, AlertCircle, Loader2, Briefcase } from "lucide-react";
import { apiFetch }     from "@/lib/apiFetch";
import { getHomeRoute } from "@/lib/auth/homeRoutes";

// ── Types ─────────────────────────────────────────────────────────────────────

interface UserProfile {
  id:    number;
  name:  string;
  email: string;
  role:  string;
}

interface FacultyDetails {
  facultyType: string | null;
}

// ── Sub-components ────────────────────────────────────────────────────────────

function ProfileField({ label, value, icon: Icon }: {
  label: string;
  value: string;
  icon:  React.ElementType;
}) {
  return (
    <div className="flex items-start gap-4 py-4 border-b border-gray-50 last:border-0">
      <div className="w-8 h-8 rounded-lg bg-purple-50 flex items-center justify-center shrink-0 mt-0.5">
        <Icon size={15} className="text-purple-600" />
      </div>
      <div>
        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide mb-0.5">
          {label}
        </p>
        <p className="text-[14px] font-semibold text-gray-800">{value}</p>
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function FacultyProfilePage() {
  const router = useRouter();

  // ── Auth — matches faculty_dashboard_page.tsx ─────────────────────────────
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    const role = localStorage.getItem("role")?.toUpperCase();
    if (role !== "FACULTY" && role !== "ADMIN") {
      router.replace(getHomeRoute(role));
      return;
    }
    setAuthChecked(true);
  }, [router]);

  // ── Profile data ──────────────────────────────────────────────────────────
  const [profile,        setProfile]       = useState<UserProfile | null>(null);
  const [facultyDetails, setFacultyDetails] = useState<FacultyDetails | null>(null);
  const [error,          setError]          = useState<string | null>(null);

  useEffect(() => {
    if (!authChecked) return;
    let cancelled = false;

    // Fetch user identity and faculty details in parallel
    Promise.all([
      apiFetch("/api/auth/me").then((r) => r.json()),
      apiFetch("/api/faculty/me").then((r) => r.json()),
    ])
      .then(([meJson, fmeJson]) => {
        if (cancelled) return;
        if (!meJson.success || !meJson.user) {
          setError("Could not load profile.");
          return;
        }
        setProfile(meJson.user);
        if (fmeJson.success && fmeJson.data?.facultyType) {
          setFacultyDetails({ facultyType: fmeJson.data.facultyType });
        }
      })
      .catch(() => {
        if (!cancelled) setError("Network error loading profile.");
      });

    return () => { cancelled = true; };
  }, [authChecked]);

  // ── Render ────────────────────────────────────────────────────────────────

  if (!authChecked) return null;

  return (
    <div className="space-y-6 text-gray-700">

      {/* Page header */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-purple-50 flex items-center justify-center">
          <User size={18} className="text-purple-600" />
        </div>
        <div>
          <h1 className="text-[18px] font-bold text-gray-950">My Profile</h1>
          <p className="text-[12px] text-gray-400 mt-0.5">Your account information</p>
        </div>
      </div>

      {/* Profile card */}
      <div className="bg-white rounded-2xl border border-gray-100
                      shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">

        {/* Avatar header */}
        <div className="px-6 py-5 border-b border-gray-50 flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-purple-100 flex items-center
                          justify-center text-purple-700 font-bold text-[18px] shrink-0">
            {profile?.name?.charAt(0)?.toUpperCase() ?? "F"}
          </div>
          <div>
            {profile ? (
              <>
                <p className="text-[16px] font-bold text-gray-950">{profile.name}</p>
                <p className="text-[12px] text-gray-400 mt-0.5">Faculty Member</p>
              </>
            ) : error ? null : (
              <div className="flex items-center gap-2 text-gray-400">
                <Loader2 size={14} className="animate-spin" />
                <span className="text-[12px]">Loading…</span>
              </div>
            )}
          </div>
        </div>

        {/* Fields */}
        <div className="px-6">
          {error && (
            <div className="flex items-center gap-2 py-6 text-red-500">
              <AlertCircle size={15} />
              <span className="text-[13px]">{error}</span>
            </div>
          )}

          {profile && (
            <>
              <ProfileField label="Full Name"  value={profile.name}  icon={User}        />
              <ProfileField label="Email"      value={profile.email} icon={Mail}        />
              <ProfileField label="Role"       value="Faculty"       icon={ShieldCheck} />
              {facultyDetails?.facultyType && (
                <ProfileField
                  label="Faculty Type"
                  value={facultyDetails.facultyType}
                  icon={Briefcase}
                />
              )}
            </>
          )}
        </div>
      </div>

    </div>
  );
}