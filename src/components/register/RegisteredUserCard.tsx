"use client";

/**
 * src/components/register/RegisteredUserCard.tsx
 *
 * Small confirmation card shown after a user is successfully created.
 * Displays the server-confirmed fields (userId, name, email, role, createdAt)
 * so the admin can verify the record before registering another user.
 *
 * Receives a RegisteredUser from the API response — displays nothing when null.
 */

import React from "react";
import { CheckCircle2 } from "lucide-react";
import {
  ROLE_LABELS,
  type RegisteredUser,
  type UserRole,
} from "@/lib/register/registerApi";

// ── Role badge colours ────────────────────────────────────────────────────────

const ROLE_BADGE: Record<UserRole, string> = {
  admin:   "bg-purple-50 text-purple-700 border-purple-100",
  faculty: "bg-blue-50   text-blue-700   border-blue-100",
  student: "bg-emerald-50 text-emerald-700 border-emerald-100",
};

interface Props {
  user: RegisteredUser;
}

export default function RegisteredUserCard({ user }: Props) {
  return (
    <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-4">
      <div className="flex items-start gap-2.5 mb-3">
        <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
        <p className="text-[12px] font-semibold text-emerald-700">
          Account created successfully
        </p>
      </div>

      <div className="space-y-1.5 pl-[23px]">
        <Row label="ID"    value={`#${user.userId}`} />
        <Row label="Name"  value={user.name} />
        <Row label="Email" value={user.email} />
        <div className="flex items-center gap-2 text-[11px]">
          <span className="text-gray-400 w-12 shrink-0">Role</span>
          <span
            className={`inline-flex px-2 py-0.5 rounded-md border text-[10px]
                        font-semibold ${ROLE_BADGE[user.role]}`}
          >
            {ROLE_LABELS[user.role]}
          </span>
        </div>
        <Row
          label="Created"
          value={new Date(user.createdAt).toLocaleString(undefined, {
            month: "short", day: "numeric", year: "numeric",
            hour:  "2-digit", minute: "2-digit",
          })}
        />
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 text-[11px]">
      <span className="text-gray-400 w-12 shrink-0">{label}</span>
      <span className="text-gray-700 font-medium truncate">{value}</span>
    </div>
  );
}