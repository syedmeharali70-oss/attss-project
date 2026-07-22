"use client";

/**
 * src/app/(dashboard)/register/page.tsx
 *
 * User Registration — Admin Portal module.
 *
 * Allows an authenticated admin to create a new system account with
 * a specific role (admin | faculty | student). The form fields and
 * validation rules are derived directly from:
 *   - Prisma User model (name, email, passwordHash, role, isActive)
 *   - Zod registerSchema (name min 2, email format, password min 6, role enum)
 *   - POST /api/auth/register response shape
 *
 * Architecture:
 *   - registerApi.ts  — all fetch/type logic
 *   - RegisterForm    — controlled form, no fetch
 *   - RegisteredUserCard — post-success confirmation
 *   - this page       — state, validation, orchestration
 */

import React, { useState, useCallback } from "react";
import { UserPlus, AlertCircle, RefreshCw } from "lucide-react";

import RegisterForm, {
  type RegisterFormValues,
  EMPTY_FORM,
}                       from "@/components/register/RegisterForm";
import RegisteredUserCard from "@/components/register/RegisteredUserCard";
import {
  registerUser,
  type FieldError,
  type RegisteredUser,
} from "@/lib/register/registerApi";

// ── Client-side validation ────────────────────────────────────────────────────
// Mirrors the Zod registerSchema constraints so the user sees errors
// before a network round-trip. The server re-validates independently.

function validateForm(values: RegisterFormValues): FieldError[] {
  const errors: FieldError[] = [];

  if (values.name.trim().length < 2)
    errors.push({ field: "name", message: "Name must be at least 2 characters." });
  if (values.name.trim().length > 120)
    errors.push({ field: "name", message: "Name must be at most 120 characters." });

  const emailRx = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRx.test(values.email))
    errors.push({ field: "email", message: "Enter a valid email address." });

  if (values.password.length < 6)
    errors.push({ field: "password", message: "Password must be at least 6 characters." });

  if (values.confirmPassword !== values.password)
    errors.push({ field: "confirmPassword", message: "Passwords do not match." });

  return errors;
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function RegisterPage() {
  const [values,       setValues]       = useState<RegisterFormValues>(EMPTY_FORM);
  const [fieldErrors,  setFieldErrors]  = useState<FieldError[]>([]);
  const [submitError,  setSubmitError]  = useState<string | null>(null);
  const [submitting,   setSubmitting]   = useState(false);
  const [lastCreated,  setLastCreated]  = useState<RegisteredUser | null>(null);

  const handleSubmit = useCallback(async () => {
    setSubmitError(null);

    // Client-side validation first
    const clientErrors = validateForm(values);
    if (clientErrors.length > 0) {
      setFieldErrors(clientErrors);
      return;
    }
    setFieldErrors([]);

    setSubmitting(true);
    const result = await registerUser({
      name:     values.name.trim(),
      email:    values.email.trim(),
      password: values.password,
      role:     values.role,
    });
    setSubmitting(false);

    if (result.ok) {
      setLastCreated(result.user);
      setValues(EMPTY_FORM);
      setFieldErrors([]);
    } else {
      setSubmitError(result.message);
      // Surface field-level errors from the server (e.g. duplicate email)
      if (result.fieldErrors.length > 0) setFieldErrors(result.fieldErrors);
    }
  }, [values]);

  function handleRegisterAnother() {
    setLastCreated(null);
    setSubmitError(null);
    setFieldErrors([]);
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-8 text-gray-700">

      {/* Page header — identical pattern to other admin modules */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl
                      border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <UserPlus size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">
              Register User
            </h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Provision a new system account with a designated role
            </p>
          </div>
        </div>

        {/* "Register another" appears after a successful creation */}
        {lastCreated && (
          <button
            onClick={handleRegisterAnother}
            className="flex items-center gap-2 text-[12px] font-bold text-[#3B96FF]
                       hover:text-[#2585FA] transition-colors"
          >
            <RefreshCw size={13} />
            Register another
          </button>
        )}
      </div>

      {/* Top-level submission error */}
      {submitError && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl text-[12px]
                        font-medium bg-red-50 text-red-600 border border-red-100">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>{submitError}</span>
        </div>
      )}

      {/* Two-column layout on md+ — form left, info/confirmation right */}
      <div className="grid grid-cols-1 md:grid-cols-[1fr_360px] gap-6 items-start">

        {/* Form card */}
        <div className="bg-white p-6 rounded-2xl border border-gray-100
                        shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
          <div className="mb-5 pb-4 border-b border-gray-50">
            <h3 className="text-[14px] font-bold text-gray-950">Account Details</h3>
            <p className="text-[11px] text-gray-400 mt-0.5">
              All fields are required. The password cannot be recovered after creation.
            </p>
          </div>
          <RegisterForm
            values={values}
            fieldErrors={fieldErrors}
            submitting={submitting}
            onChange={setValues}
            onSubmit={handleSubmit}
          />
        </div>

        {/* Right panel — confirmation or role guide */}
        <div className="space-y-4">

          {/* Newly created user confirmation */}
          {lastCreated && <RegisteredUserCard user={lastCreated} />}

          {/* Role reference card — always visible */}
          <div className="bg-white p-5 rounded-2xl border border-gray-100
                          shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
            <h3 className="text-[12px] font-bold text-gray-700 mb-3">
              Role Reference
            </h3>
            <div className="space-y-3">
              {(["admin", "faculty", "student"] as const).map((r) => {
                const badgeColors: Record<string, string> = {
                  admin:   "bg-purple-50 text-purple-700 border-purple-100",
                  faculty: "bg-blue-50   text-blue-700   border-blue-100",
                  student: "bg-emerald-50 text-emerald-700 border-emerald-100",
                };
                const roleLabels: Record<string, string> = {
                  admin:   "Administrator",
                  faculty: "Faculty",
                  student: "Student",
                };
                const roleDesc: Record<string, string> = {
                  admin:   "Full system access — scheduling, publishing, and user management",
                  faculty: "Access to assigned timetable views and constraint preferences",
                  student: "Read-only access to personal class schedule",
                };
                return (
                  <div key={r} className="flex items-start gap-2.5">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md border
                                  text-[10px] font-semibold shrink-0 mt-0.5
                                  ${badgeColors[r]}`}
                    >
                      {roleLabels[r]}
                    </span>
                    <p className="text-[11px] text-gray-400 leading-snug">
                      {roleDesc[r]}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Security notice */}
          <div className="bg-amber-50 border border-amber-100 rounded-xl p-4">
            <p className="text-[11px] text-amber-700 leading-relaxed">
              <span className="font-semibold">Security note:</span> Passwords are
              hashed using bcrypt before storage. Advise users to change their
              password on first login.
            </p>
          </div>

        </div>
      </div>
    </div>
  );
}