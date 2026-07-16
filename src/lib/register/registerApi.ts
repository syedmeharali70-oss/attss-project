/**
 * src/lib/register/registerApi.ts
 *
 * Client-side data layer for the User Registration module.
 * Wraps POST /api/auth/register and owns all type definitions
 * and auth-header construction for this module.
 *
 * This file is intentionally free of React. It can be imported
 * by components and tested without a DOM.
 */

// ── Types ─────────────────────────────────────────────────────────────────────

export type UserRole = "admin" | "faculty" | "student";

export interface RegisterPayload {
  name:     string;
  email:    string;
  password: string;
  role:     UserRole;
}

export interface RegisteredUser {
  userId:    number;
  name:      string;
  email:     string;
  role:      UserRole;
  createdAt: string;
}

export interface FieldError {
  field:   string;
  message: string;
}

export type RegisterResult =
  | { ok: true;  user: RegisteredUser }
  | { ok: false; message: string; fieldErrors: FieldError[] };

// ── Auth helper ───────────────────────────────────────────────────────────────

/**
 * Returns the auth headers expected by the register API route.
 * Reads the JWT from the cookie — call only in browser contexts
 * (useEffect / event handlers), never during SSR.
 */
export function getRegisterAuthHeaders(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
  const token  = match ? match[2] : "";
  const role   = localStorage.getItem("role") || "ADMIN";
  return {
    "Content-Type": "application/json",
    Authorization:  `Bearer ${token}`,
    "x-user-role":  role,
  };
}

// ── API call ──────────────────────────────────────────────────────────────────

/**
 * POST /api/auth/register
 *
 * Returns a discriminated-union result so callers can handle success
 * and failure with a simple `if (result.ok)` check.
 * Field-level errors are surfaced separately from the top-level message
 * so form inputs can show inline validation feedback.
 */
export async function registerUser(
  payload: RegisterPayload,
): Promise<RegisterResult> {
  const headers = getRegisterAuthHeaders();

  try {
    const res  = await fetch("/api/auth/register", {
      method:  "POST",
      headers,
      body:    JSON.stringify(payload),
    });

    const json = await res.json() as Record<string, unknown>;

    if (res.status === 201 && json.success) {
      return {
        ok:   true,
        user: json.data as RegisteredUser,
      };
    }

    // Validation errors from formatZodErrors: { field, message }[]
    const fieldErrors: FieldError[] = Array.isArray(json.errors)
      ? (json.errors as FieldError[])
      : [];

    return {
      ok:          false,
      message:     typeof json.message === "string"
                     ? json.message
                     : "Registration failed. Please try again.",
      fieldErrors,
    };
  } catch {
    return {
      ok:          false,
      message:     "Network error. Please check your connection and try again.",
      fieldErrors: [],
    };
  }
}

// ── Display helpers ───────────────────────────────────────────────────────────

export const ROLE_LABELS: Record<UserRole, string> = {
  admin:   "Administrator",
  faculty: "Faculty",
  student: "Student",
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  admin:   "Full system access — scheduling, publishing, and user management",
  faculty: "Access to assigned timetable views and constraint preferences",
  student: "Read-only access to personal class schedule",
};