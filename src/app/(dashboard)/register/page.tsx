"use client";

import { useState } from "react";

export default function RegisterPage() {
  const [formData, setFormData] = useState({
    email: "",
    password: "",
    role: "student", 
  });
  
  const [message, setMessage] = useState({ type: "", text: "" });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage({ type: "", text: "" });

    try {
      const token = localStorage.getItem("token");
      
      // 🎯 STRICT URL PATH MATCHING YOUR FOLDER STRUCTURE
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          email: formData.email,
          password: formData.password,
          role: formData.role,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        setMessage({ 
          type: "success", 
          text: `Account successfully created for ${formData.role.toUpperCase()}! 🎉` 
        });
        setFormData({ email: "", password: "", role: "student" });
      } else {
        setMessage({ type: "error", text: data.message || "Registration failed." });
      }
    } catch (err) {
      setMessage({ type: "error", text: "Network communication error." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#E6F2FF] p-4">
      <div className="w-full max-w-[500px] bg-white rounded-[12px] shadow-lg p-12">
        
        <div className="mb-8">
          <h2 className="text-[20px] font-bold text-[#2C3A4B] mb-2">Initialize Account</h2>
          <p className="text-[13px] text-gray-400">Add credentials directly to the system tables.</p>
        </div>

        {message.text && (
          <div className={`p-4 mb-6 rounded-lg text-xs font-mono ${
            message.type === "success" ? "bg-green-50 text-green-600" : "bg-red-50 text-red-600"
          }`}>
            {message.text}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          
          <div>
            <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">Email Address</label>
            <input
              type="email"
              required
              placeholder="user@university.edu"
              className="w-full border-b border-gray-200 outline-none py-2 text-[15px]"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">System Role</label>
            <select
              className="w-full border-b border-gray-200 outline-none py-2 text-[15px] bg-transparent cursor-pointer"
              value={formData.role}
              onChange={(e) => setFormData({ ...formData, role: e.target.value })}
            >
              <option value="student">Student</option>
              <option value="faculty">Faculty</option>
              <option value="admin">Admin</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">Password</label>
            <input
              type="password"
              required
              placeholder="••••••••"
              className="w-full border-b border-gray-200 outline-none py-2 text-[15px]"
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
            />
          </div>

          <div className="pt-4">
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-[8px] bg-[#3B96FF] text-white font-semibold transition disabled:bg-blue-300"
            >
              {loading ? "PROVISIONING..." : "REGISTER USER"}
            </button>
          </div>

        </form>
      </div>
    </div>
  );
}