import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

/** A little shopfront with a striped awning: the local business we serve. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-8", className)} aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#bd4d2b" />
      <rect x="11" y="14" width="42" height="9" rx="3" fill="#fbf6ef" />
      <g fill="#fbf6ef">
        <circle cx="16.25" cy="23" r="5.25" /><circle cx="26.75" cy="23" r="5.25" />
        <circle cx="37.25" cy="23" r="5.25" /><circle cx="47.75" cy="23" r="5.25" />
      </g>
      <g fill="#eea688"><circle cx="21.5" cy="23" r="5.25" /><circle cx="42.5" cy="23" r="5.25" /></g>
      <rect x="15" y="30" width="34" height="21" rx="2" fill="#fbf6ef" />
      <rect x="28" y="36" width="8" height="15" rx="1.5" fill="#9b3d23" />
      <rect x="18.5" y="34" width="6.5" height="6.5" rx="1.2" fill="#f6cbb5" />
      <rect x="39" y="34" width="6.5" height="6.5" rx="1.2" fill="#f6cbb5" />
    </svg>
  );
}

export function Logo({ dark = false, to = "/" }: { dark?: boolean; to?: string }) {
  return (
    <Link to={to} className="flex items-center gap-2.5 font-display text-xl font-semibold tracking-tight">
      <LogoMark />
      <span className={dark ? "text-cream" : "text-ink"}>
        LocalBiz<span className={cn("italic", dark ? "text-clay-300" : "text-clay-600")}> Cloud</span>
      </span>
    </Link>
  );
}
