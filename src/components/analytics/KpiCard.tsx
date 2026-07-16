"use client";

/**
 * src/components/analytics/KpiCard.tsx
 *
 * Single KPI summary card used on the analytics dashboard.
 * Displays a label, a primary value, and an optional sub-label.
 * Null values render as "—" (em-dash) rather than "0" or "NaN".
 */

import React from "react";
import { type LucideIcon } from "lucide-react";

interface Props {
  label:    string;
  value:    string | number | null;
  subLabel?: string;
  icon:     LucideIcon;
  iconBg:   string;   // Tailwind bg class  e.g. "bg-[#EEF5FF]"
  iconColor:string;   // Tailwind text class e.g. "text-[#3B96FF]"
}

export default function KpiCard({
  label, value, subLabel, icon: Icon, iconBg, iconColor,
}: Props) {
  const display = value === null || value === undefined ? "—" : value;

  return (
    <div className="bg-white rounded-xl border border-gray-100
                    shadow-[0_2px_8px_rgba(0,0,0,0.02)] p-4">
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide mb-1">
            {label}
          </p>
          <p className="text-[26px] font-bold text-gray-950 leading-none truncate">
            {display}
          </p>
          {subLabel && (
            <p className="text-[11px] text-gray-400 mt-1">{subLabel}</p>
          )}
        </div>
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ml-3 ${iconBg}`}>
          <Icon size={17} className={iconColor} />
        </div>
      </div>
    </div>
  );
}