"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { PlanBadge as Badge, BadgeTone } from "@/lib/planBadge";

const TONE: Record<BadgeTone, string> = {
  admin: "bg-purple-600/20 text-purple-200 border-purple-500/50",
  paid: "bg-blue-600/20 text-blue-200 border-blue-500/50",
  grant: "bg-emerald-600/20 text-emerald-200 border-emerald-500/50",
  trial: "bg-amber-500/20 text-amber-200 border-amber-500/50",
  warn: "bg-red-600/20 text-red-200 border-red-500/50",
  free: "bg-slate-700/40 text-slate-300 border-slate-600",
};

// Small pill next to the account icon. Shows nothing until the plan is known, and nothing if the lookup fails.
export default function PlanBadge() {
  const [badge, setBadge] = useState<Badge | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/user/plan")
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => { if (alive && b && typeof b.text === "string") setBadge(b); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  if (!badge) return null;
  return (
    <Link
      href={badge.href}
      title={badge.title}
      data-testid="plan-badge"
      className={`hidden sm:inline-flex items-center whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold transition-colors hover:brightness-125 ${TONE[badge.tone]}`}
    >
      {badge.text}
    </Link>
  );
}
