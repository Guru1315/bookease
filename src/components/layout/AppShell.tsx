import {
  Activity, BarChart3, Building2, CalendarCheck, CalendarDays, ChevronsUpDown, CreditCard, ExternalLink, FileText, Gauge, LogOut, Menu,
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
        <button className="flex w-full items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 text-left transition hover:border-violet-400/40 hover:bg-white/[0.06] cursor-pointer">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[linear-gradient(135deg,#8b5cf6,#d946ef)] text-base font-semibold text-white shadow-[0_0_20px_-4px_rgb(168_85_247/.7)]">
            {business?.name.slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-ink">{business?.name}</span>
            <span className="block truncate text-xs text-muted-foreground">/{business?.slug}</span>
          </span>
          <ChevronsUpDown className="size-4 text-stone-400" />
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
      <div className="px-5 pt-5 pb-5"><Logo to="/app" /></div>
      <div className="px-3"><BusinessSwitcher /></div>
      <nav className="mt-5 flex-1 space-y-0.5 overflow-y-auto px-3" aria-label="Main">
        {nav.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.to === "/app"} onClick={onNavigate}
            className={({ isActive }) => cn("group flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition",
              isActive ? "bg-[linear-gradient(90deg,rgb(139_92_246/.22),rgb(139_92_246/.04))] text-white shadow-[inset_2px_0_0_#a78bfa]" : "text-stone-600 hover:bg-white/[0.04] hover:text-white")}>
            {({ isActive }) => (
              <>
                <i.icon className={cn("size-4", isActive ? "text-violet-300 drop-shadow-[0_0_6px_rgb(167_139_250/.9)]" : "text-stone-400 group-hover:text-stone-600")} />
                {i.label}
              </>
            )}
          </NavLink>
        ))}
        <div className="mt-4 border-t border-white/[0.06] pt-4">
          {business && (
            <a href={`/b/${business.slug}`} target="_blank" rel="noreferrer"
              className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-stone-600 hover:bg-white/[0.04] hover:text-white">
              <ExternalLink className="size-4 text-stone-400" /> Public booking page
            </a>
          )}
          <NavLink to="/my" onClick={onNavigate} className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-stone-600 hover:bg-white/[0.04] hover:text-white">
            <UserRound className="size-4 text-stone-400" /> My bookings
          </NavLink>
          {profile?.is_approver && (
            <NavLink to="/admin#approvals" onClick={onNavigate} className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold text-fuchsia-300 hover:bg-white/[0.04]">
              <CalendarCheck className="size-4" /> Approvals & services
            </NavLink>
          )}
          {profile?.is_platform_admin && (
            <NavLink to="/admin" onClick={onNavigate} className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-amber-300 hover:bg-white/[0.04]">
              <ShieldCheck className="size-4" /> Platform admin
            </NavLink>
          )}
        </div>
      </nav>
      {business && (
        <div className="mx-3 mb-4 neon-border overflow-hidden rounded-2xl bg-[radial-gradient(120%_120%_at_0%_0%,rgb(139_92_246/.22),transparent_60%)] p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-white"><Sparkles className="size-4" /> Share your page</p>
          <p className="mt-1 text-xs leading-relaxed text-stone-600">Post your booking link on WhatsApp or Instagram so customers can book themselves.</p>
          <a href={`/b/${business.slug}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-violet-300 hover:underline">
            /b/{business.slug} <ExternalLink className="size-3" />
          </a>
        </div>
      )}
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
        <button className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] py-1 pr-3 pl-1 text-sm transition hover:bg-white/[0.08] cursor-pointer" aria-label="Account menu">
          {profile?.avatar_url
            ? <img src={profile.avatar_url} alt="" className="size-7 rounded-full" referrerPolicy="no-referrer" />
            : <span className="grid size-7 place-items-center rounded-full bg-violet-500/25 text-xs font-bold text-violet-200">{name.slice(0, 1)}</span>}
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
    <div className="min-h-screen bg-neon">
      <div className="pointer-events-none fixed inset-0 bg-grid opacity-60" aria-hidden="true" />
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-white/[0.06] bg-[#0a0a11]/80 backdrop-blur-xl lg:block">
        <SidebarContent />
      </aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 border-r border-white/10 bg-[#0b0b12] shadow-2xl">
            <button className="absolute top-5 right-3 rounded-full p-1 text-stone-500 hover:text-white cursor-pointer" onClick={() => setOpen(false)} aria-label="Close menu"><X className="size-5" /></button>
            <SidebarContent onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-white/[0.06] bg-[#07070c]/70 px-4 backdrop-blur-xl md:px-8">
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
        <main className="relative mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
