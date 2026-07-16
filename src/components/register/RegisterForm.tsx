"use client";

/**
 * src/components/register/RegisterForm.tsx
 *
 * Controlled form for user registration.
 * Receives field values, change handlers, field errors, and submission
 * state as props — it owns no network logic.
 *
 * Design follows the same pattern used across the AUTTSS admin modules:
 * card container, labeled inputs with bottom-border focus style,
 * inline field-level error messages, and the standard blue submit button.
 */

import React from "react";
import { User, Mail, Lock, ShieldCheck, Loader2 } from "lucide-react";
import {
  ROLE_LABELS,
  ROLE_DESCRIPTIONS,
  type UserRole,
  type FieldError,
} from "@/lib/register/registerApi";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface RegisterFormValues {
  name:            string;
  email:           string;
  password:        string;
  confirmPassword: string;
  role:            UserRole;
}

export const EMPTY_FORM: RegisterFormValues = {
  name:            "",
  email:           "",
  password:        "",
  confirmPassword: "",
  role:            "faculty",
};

interface Props {
  values:       RegisterFormValues;
  fieldErrors:  FieldError[];
  submitting:   boolean;
  onChange:     (next: RegisterFormValues) => void;
  onSubmit:     () => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fieldError(fieldErrors: FieldError[], name: string): string | undefined {
  return fieldErrors.find((e) => e.field === name)?.message;
}

// ── Field wrapper ─────────────────────────────────────────────────────────────

function Field({
  label,
  icon: Icon,
  error,
  children,
}: {
  label:    string;
  icon:     React.ElementType;
  error?:   string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-[11px] font-bold text-gray-400 uppercase
                        tracking-wider mb-1.5 flex items-center gap-1.5">
        <Icon size={11} className="text-gray-300" />
        {label}
      </label>
      {children}
      {error && (
        <p className="mt-1 text-[11px] text-red-500 font-medium">{error}</p>
      )}
    </div>
  );
}

// ── Input styles ──────────────────────────────────────────────────────────────

const inputCls =
  "w-full border-b border-gray-200 outline-none py-2 text-[14px] text-gray-800 " +
  "placeholder:text-gray-300 focus:border-[#3B96FF] transition-colors bg-transparent";

// ── Component ─────────────────────────────────────────────────────────────────

export default function RegisterForm({
  values,
  fieldErrors,
  submitting,
  onChange,
  onSubmit,
}: Props) {

  function set<K extends keyof RegisterFormValues>(
    key: K, value: RegisterFormValues[K],
  ) {
    onChange({ ...values, [key]: value });
  }

  return (
    <div className="space-y-5">

      {/* Name */}
      <Field label="Full Name" icon={User} error={fieldError(fieldErrors, "name")}>
        <input
          type="text"
          placeholder="e.g. Dr. Ayesha Khan"
          className={inputCls}
          value={values.name}
          onChange={(e) => set("name", e.target.value)}
          disabled={submitting}
          maxLength={120}
        />
      </Field>

      {/* Email */}
      <Field label="Email Address" icon={Mail} error={fieldError(fieldErrors, "email")}>
        <input
          type="email"
          placeholder="user@university.edu"
          className={inputCls}
          value={values.email}
          onChange={(e) => set("email", e.target.value)}
          disabled={submitting}
        />
      </Field>

      {/* Role */}
      <Field label="System Role" icon={ShieldCheck} error={fieldError(fieldErrors, "role")}>
        <select
          className={`${inputCls} cursor-pointer`}
          value={values.role}
          onChange={(e) => set("role", e.target.value as UserRole)}
          disabled={submitting}
        >
          {(["admin", "faculty", "student"] as UserRole[]).map((r) => (
            <option key={r} value={r}>{ROLE_LABELS[r]}</option>
          ))}
        </select>
        {/* Role description hint */}
        <p className="mt-1.5 text-[11px] text-gray-400 leading-snug">
          {ROLE_DESCRIPTIONS[values.role]}
        </p>
      </Field>

      {/* Password */}
      <Field label="Password" icon={Lock} error={fieldError(fieldErrors, "password")}>
        <input
          type="password"
          placeholder="Min. 6 characters"
          className={inputCls}
          value={values.password}
          onChange={(e) => set("password", e.target.value)}
          disabled={submitting}
        />
      </Field>

      {/* Confirm password — client-side only, not sent to API */}
      <Field label="Confirm Password" icon={Lock}
             error={fieldError(fieldErrors, "confirmPassword")}>
        <input
          type="password"
          placeholder="Re-enter password"
          className={inputCls}
          value={values.confirmPassword}
          onChange={(e) => set("confirmPassword", e.target.value)}
          disabled={submitting}
        />
      </Field>

      {/* Submit */}
      <div className="pt-2">
        <button
          type="button"
          onClick={onSubmit}
          disabled={submitting}
          className="w-full py-2.5 rounded-xl bg-[#3B96FF] text-white text-[13px]
                     font-bold shadow-[0_4px_12px_rgba(59,150,255,0.15)]
                     hover:bg-[#2585FA] transition-all
                     disabled:opacity-60 disabled:cursor-not-allowed
                     flex items-center justify-center gap-2"
        >
          {submitting ? (
            <>
              <Loader2 size={14} className="animate-spin" />
              Creating account…
            </>
          ) : (
            "Create Account"
          )}
        </button>
      </div>

    </div>
  );
}