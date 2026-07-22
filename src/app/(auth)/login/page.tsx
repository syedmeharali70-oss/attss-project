"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { apiFetch } from "@/lib/apiFetch";
import { getHomeRoute } from "@/lib/auth/homeRoutes";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const router = useRouter();

  // If the user already has a valid HttpOnly session cookie,
  // redirect them directly to their role-specific dashboard.
  useEffect(() => {
    let cancelled = false;

    apiFetch("/api/auth/me")
      .then((res) => {
        if (cancelled) return null;
        if (!res.ok) return null;
        return res.json();
      })
      .then((data: { user: { role: string } } | null) => {
        if (cancelled || !data) return;
        router.replace(getHomeRoute(data.user.role));
      })
      .catch(() => {
        // Not logged in — remain on login page.
      });

    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();

    setLoading(true);
    setError("");

    try {
      const res = await apiFetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email,
          password,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        // Store only display information.
        // Authentication is now handled entirely by the HttpOnly cookie.
        localStorage.setItem("role", data.user.role);

        if (data.user.name) {
          localStorage.setItem("name", data.user.name);
        }

        router.push(getHomeRoute(data.user.role));
      } else {
        setError(data.message || "Invalid email or password");
      }
    } catch {
      setError("Something went wrong. Is the server running?");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#E6F2FF] font-sans p-4">
      <div className="w-full max-w-[500px] bg-white rounded-[12px] shadow-[0_10px_40px_rgba(0,0,0,0.04)] p-12 relative">
        <div className="flex items-center gap-3 mb-10">
          <div className="w-12 h-12 rounded-full bg-[#3B96FF] flex items-center justify-center text-white font-bold text-sm tracking-wider shadow-[0_4px_12px_rgba(59,150,255,0.2)]">
            AU
          </div>

          <div>
            <h3 className="text-[15px] font-semibold text-gray-900 leading-tight">
              AUTTSS Portal
            </h3>

            <p className="text-[13px] text-gray-400">
              University Scheduler
            </p>
          </div>
        </div>

        <div className="mb-8">
          <h2 className="text-[20px] font-bold text-[#2C3A4B] mb-2">
            Welcome Back
          </h2>

          <p className="text-[13px] text-gray-400">
            Please enter your credentials to access the system.
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3.5 mb-6 rounded-lg text-sm font-medium bg-red-50 text-red-600 border border-red-100">
            <ShieldAlert size={18} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-8">
          <div className="relative border-b border-gray-200 focus-within:border-[#3B96FF] transition-colors pb-1">
            <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">
              E-mail Address
            </label>

            <input
              type="email"
              required
              placeholder="admin@university.edu"
              className="w-full bg-transparent text-[15px] text-gray-800 placeholder-gray-300 outline-none py-1"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="relative border-b border-gray-200 focus-within:border-[#3B96FF] transition-colors pb-1">
            <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">
              Password
            </label>

            <input
              type="password"
              required
              placeholder="••••••••"
              className="w-full bg-transparent text-[15px] text-gray-800 placeholder-gray-300 outline-none py-1 tracking-widest"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <div className="pt-4">
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-[8px] bg-[#3B96FF] text-[14px] font-semibold text-white hover:bg-[#2585FA] shadow-[0_4px_14px_rgba(59,150,255,0.3)] transition disabled:bg-blue-300 active:scale-[0.98]"
            >
              {loading ? "LOGGING IN..." : "SIGN IN"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}