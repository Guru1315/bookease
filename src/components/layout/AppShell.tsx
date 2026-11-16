import {
  Activity, BarChart3, Building2, CalendarDays, ChevronsUpDown, CreditCard, ExternalLink, FileText, Gauge, LogOut, Menu,
  Plus, Settings, ShieldCheck, Sparkles, Ticket, UserRound, Users, Wrench, X, Contact,
} from "lucide-react";
import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/lib/auth";
import { useBusiness } from "@/lib/business";
import { cn } from "@/lib/utils";
import { Logo, LogoMark } from "./Logo";

interface NavItem { to: string; label: string; icon: React.ComponentType<{ className?: string }>; show: boolean }

function useNav(): NavItem[] {
  const { isOwner, canBill } = useBusiness();
  return [
    { to: "/app", label: "Dashboard", icon: Gauge, show: true },
    { to: "/app/appointments", label: "Appointments", icon: CalendarDays, show: true },
    { to: "/app/customers", label: "Customers", icon: Contact, show: true },
    { to: "/app/services", label: "Services", icon: Wrench, show: true },
    { to: "/app/team", label: "Team", icon: Users, show: isOwner },
    { to: "/app/invoices", label: "Invoices", icon: FileText, show: canBill },
    { to: "/app/payments", label: "Payments", icon: CreditCard, show: canBill },
    { to: "/app/reports", label: "Reports", icon: BarChart3, show: canBill },
    { to: "/app/automation", label: "Automation & email", icon: Activity, show: isOwner },
    { to: "/app/subscription", label: "Subscription", icon: Ticket, show: isOwner },
    { to: "/app/settings", label: "Settings", icon: Settings, show: isOwner },
  ].filter((i) => i.show);
}

function BusinessSwitcher() {
  const { memberships, business, select } = useBusiness();
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-left transition hover:bg-white/10 cursor-pointer">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-500 text-sm font-bold text-white">
            {business?.name.slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-white">{business?.name}</span>
            <span className="block truncate text-xs text-indigo-200/60">/{business?.slug}</span>
          </span>
          <ChevronsUpDown className="size-4 text-indigo-200/60" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-64" align="start">
        <DropdownMenuLabel>Your businesses</DropdownMenuLabel>
        {memberships.map((m) => (
          <DropdownMenuItem key={m.business_id} onSelect={() => { select(m.business_id); navigate("/app"); }}>
            <Building2 /> <span className="flex-1 truncate">{m.businesses.name}</span>
            <span className="text-xs text-muted-foreground">{m.role}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate("/onboarding")}><Plus /> Create another business</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const nav = useNav();
  const { business } = useBusiness();
  const { profile } = useAuth();
  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-5 pb-4"><Logo dark to="/app" /></div>
      <div className="px-3"><BusinessSwitcher /></div>
      <nav className="mt-5 flex-1 space-y-0.5 overflow-y-auto px-3" aria-label="Main">
        {nav.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.to === "/app"} onClick={onNavigate}
            className={({ isActive }) => cn("group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
              isActive ? "bg-white/12 text-white shadow-inner shadow-white/5" : "text-indigo-100/70 hover:bg-white/6 hover:text-white")}>
            {({ isActive }) => (
              <>
                <i.icon className={cn("size-4", isActive ? "text-cyan-300" : "text-indigo-200/50 group-hover:text-indigo-100")} />
                {i.label}
              </>
            )}
          </NavLink>
        ))}
        <div className="mt-4 border-t border-white/10 pt-4">
          {business && (
            <a href={`/b/${business.slug}`} target="_blank" rel="noreferrer"
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-indigo-100/70 hover:bg-white/6 hover:text-white">
              <ExternalLink className="size-4 text-indigo-200/50" /> Public booking page
            </a>
          )}
          <NavLink to="/my" onClick={onNavigate} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-indigo-100/70 hover:bg-white/6 hover:text-white">
            <UserRound className="size-4 text-indigo-200/50" /> My bookings
          </NavLink>
          {profile?.is_platform_admin && (
            <NavLink to="/admin" onClick={onNavigate} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-amber-200/90 hover:bg-white/6 hover:text-amber-100">
              <ShieldCheck className="size-4" /> Platform admin
            </NavLink>
          )}
        </div>
      </nav>
      {/* tiny skyline motif */}
      <div className="relative mx-3 mb-3 mt-2 h-16 overflow-hidden rounded-xl bg-gradient-to-t from-indigo-900/60 to-transparent">
        <svg viewBox="0 0 240 64" className="absolute bottom-0 w-full" aria-hidden="true">
          {[[4, 30], [22, 44], [44, 22], [60, 52], [84, 34], [104, 58], [126, 26], [146, 46], [170, 38], [190, 54], [214, 30]].map(([x, h], i) => (
            <g key={i}>
              <rect x={x} y={64 - h} width={18} height={h} fill="#1e1b4b" />
              {Array.from({ length: Math.floor(h / 9) }).map((_, k) => (
                <rect key={k} x={x + 4 + (k % 2) * 6} y={64 - h + 5 + k * 8} width={3} height={3} fill={k % 3 ? "#fde68a" : "#a5f3fc"}
                  className="lb-window" style={{ animationDuration: `${3 + ((i + k) % 5)}s`, ["--o" as string]: 0.8 } as React.CSSProperties} />
              ))}
            </g>
          ))}
        </svg>
        <Sparkles className="absolute top-2 right-2 size-3.5 text-cyan-300/60" />
      </div>
    </div>
  );
}

function UserMenu() {
  const { profile, session, signOut } = useAuth();
  const navigate = useNavigate();
  const name = profile?.full_name ?? session?.user.email ?? "Account";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex items-center gap-2 rounded-full border bg-white py-1 pr-3 pl-1 text-sm shadow-xs transition hover:bg-muted cursor-pointer" aria-label="Account menu">
          {profile?.avatar_url
            ? <img src={profile.avatar_url} alt="" className="size-7 rounded-full" referrerPolicy="no-referrer" />
            : <span className="grid size-7 place-items-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">{name.slice(0, 1)}</span>}
          <span className="hidden max-w-36 truncate font-medium sm:block">{name}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="truncate">{session?.user.email}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => navigate("/profile")}><UserRound /> Profile</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate("/my")}><CalendarDays /> My bookings</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={async () => { await signOut(); navigate("/"); }}><LogOut /> Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell() {
  const [open, setOpen] = useState(false);
  const { business, membership } = useBusiness();
  return (
    <div className="min-h-screen bg-[radial-gradient(80%_50%_at_100%_0%,rgba(99,102,241,.06),transparent)]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 bg-gradient-to-b from-[#0b1026] via-[#0f1335] to-[#141045] lg:block">
        <SidebarContent />
      </aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-gradient-to-b from-[#0b1026] to-[#141045] shadow-2xl">
            <button className="absolute top-5 right-3 rounded-md p-1 text-white/70 hover:text-white cursor-pointer" onClick={() => setOpen(false)} aria-label="Close menu"><X className="size-5" /></button>
            <SidebarContent onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur-xl md:px-8">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu /></Button>
          <Link to="/app" className="lg:hidden"><LogoMark className="size-7" /></Link>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{business?.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {membership?.role === "owner" ? "Owner" : "Staff"} · {business?.timezone}
            </p>
          </div>
          <UserMenu />
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
