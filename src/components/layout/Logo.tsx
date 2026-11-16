import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-8", className)} aria-hidden="true">
      <defs>
        <linearGradient id="lbm" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#818cf8" />
          <stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="#0b1026" />
      <rect x="12" y="26" width="10" height="26" rx="2" fill="url(#lbm)" />
      <rect x="27" y="12" width="10" height="40" rx="2" fill="url(#lbm)" />
      <rect x="42" y="20" width="10" height="32" rx="2" fill="url(#lbm)" opacity=".85" />
      <rect x="30" y="17" width="4" height="4" fill="#fde68a" />
      <rect x="30" y="25" width="4" height="4" fill="#fde68a" />
      <rect x="15" y="31" width="4" height="4" fill="#fde68a" />
    </svg>
  );
}

export function Logo({ dark = false, to = "/" }: { dark?: boolean; to?: string }) {
  return (
    <Link to={to} className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight">
      <LogoMark />
      <span className={dark ? "text-white" : "text-slate-900"}>
        LocalBiz<span className={dark ? "text-cyan-300" : "text-indigo-600"}> Cloud</span>
      </span>
    </Link>
  );
}
