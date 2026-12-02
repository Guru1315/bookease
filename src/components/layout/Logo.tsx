import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

/** Neon mark: a calendar tile with a glowing check, on a violet→cyan gradient. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-8 drop-shadow-[0_0_12px_rgb(168_85_247/.55)]", className)} aria-hidden="true">
      <defs>
        <linearGradient id="lbmark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8b5cf6" />
          <stop offset=".55" stopColor="#d946ef" />
          <stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill="url(#lbmark)" />
      <rect x="13" y="16" width="38" height="34" rx="8" fill="#0b0b12" fillOpacity=".55" stroke="#fff" strokeOpacity=".9" strokeWidth="3" />
      <path d="M13 26h38" stroke="#fff" strokeOpacity=".9" strokeWidth="3" />
      <path d="M23 11v9M41 11v9" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M24 38l6 5 11-11" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ dark: _dark = true, to = "/" }: { dark?: boolean; to?: string }) {
  void _dark;
  return (
    <Link to={to} className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
      <LogoMark />
      <span className="text-white">
        LocalBiz<span className="text-neon"> Cloud</span>
      </span>
    </Link>
  );
}
