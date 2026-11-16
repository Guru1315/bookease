import { motion } from "framer-motion";
import {
  ArrowRight, BarChart3, BellRing, Building2, CalendarCheck2, CheckCircle2, Clock, CloudCog, CreditCard, Database,
  FileText, Globe2, KeyRound, Lock, Mail, Menu, Network, Receipt, Scissors, ServerCog, ShieldCheck, Sparkles,
  Timer, Users, Wrench, X, GraduationCap, Briefcase, HardDrive, Workflow,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Skyline } from "@/components/landing/Skyline";
import { Logo } from "@/components/layout/Logo";
import { Button } from "@/components/ui/button";
import { useQuery } from "@/hooks/use-query";
import { useAuth } from "@/lib/auth";
import { money } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const reveal = {
  initial: { opacity: 0, y: 28 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-80px" },
  transition: { duration: 0.6, ease: [0.2, 0.8, 0.2, 1] as const },
};

function Nav() {
  const { session } = useAuth();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const links = [["Features", "#features"], ["Automation", "#automation"], ["Cloud architecture", "#cloud"], ["Pricing", "#pricing"]];
  return (
    <header className="fixed inset-x-0 top-0 z-40 px-3">
      <div className={cn("mx-auto mt-3 flex max-w-6xl items-center justify-between rounded-2xl px-4 py-2.5 transition-colors duration-300 md:px-5",
        scrolled ? "border border-white/10 bg-[#0b1026]/85 shadow-xl shadow-indigo-950/30 backdrop-blur-xl" : "glass")}>
        <Logo dark />
        <nav className="hidden items-center gap-7 text-sm text-indigo-100/80 md:flex">
          {links.map(([l, h]) => <a key={h} href={h} className="transition hover:text-white">{l}</a>)}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          {session ? (
            <Button asChild variant="glow"><Link to="/app">Open dashboard <ArrowRight /></Link></Button>
          ) : (
            <>
              <Button asChild variant="ghost" className="text-white hover:bg-white/10 hover:text-white"><Link to="/login">Sign in</Link></Button>
              <Button asChild variant="glow"><Link to="/login?next=/onboarding">Start free</Link></Button>
            </>
          )}
        </div>
        <button className="rounded-lg p-2 text-white md:hidden cursor-pointer" onClick={() => setOpen((v) => !v)} aria-label="Menu">
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>
      {open && (
        <div className="mx-3 mt-2 grid gap-1 rounded-2xl p-3 glass md:hidden">
          {links.map(([l, h]) => <a key={h} href={h} onClick={() => setOpen(false)} className="rounded-lg px-3 py-2 text-indigo-100 hover:bg-white/10">{l}</a>)}
          <Button asChild variant="glow" className="mt-1"><Link to={session ? "/app" : "/login"}>{session ? "Open dashboard" : "Sign in with Google"}</Link></Button>
        </div>
      )}
    </header>
  );
}

function FloatingCard({ className, icon: Icon, title, sub, tone, delay }: { className: string; icon: typeof Mail; title: string; sub: string; tone: string; delay: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 30, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay, duration: 0.8 }}
      className={cn("absolute hidden lg:block", className)}
    >
      <div className="lb-float flex items-center gap-3 rounded-2xl px-4 py-3 shadow-2xl shadow-indigo-950/50 glass" style={{ animationDelay: `${delay}s` }}>
        <span className={cn("grid size-10 place-items-center rounded-xl", tone)}><Icon className="size-5 text-white" /></span>
        <div>
          <div className="text-sm font-semibold text-white">{title}</div>
          <div className="text-xs text-indigo-100/70">{sub}</div>
        </div>
      </div>
    </motion.div>
  );
}

function Hero() {
  const { session } = useAuth();
  return (
    <section className="relative isolate flex min-h-[100svh] items-center overflow-hidden">
      <Skyline />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(42%_40%_at_50%_44%,rgba(5,8,22,.78),rgba(5,8,22,.35)_60%,transparent_100%)]" />
      <div className="relative z-10 mx-auto w-full max-w-6xl px-5 pt-28 pb-48 md:pb-56">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }}
          className="mx-auto mb-6 flex w-fit items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium text-indigo-100 glass">
          <Sparkles className="size-3.5 text-cyan-300" /> Native cloud automation · Supabase Edge Functions · Real email delivery
        </motion.div>
        <motion.h1 initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.1 }}
          className="mx-auto max-w-4xl text-center text-4xl font-bold leading-[1.05] text-white sm:text-6xl md:text-7xl">
          Your business, <span className="text-gradient">running in the cloud</span> while you work.
        </motion.h1>
        <motion.p initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.25 }}
          className="mx-auto mt-6 max-w-2xl text-center text-base text-indigo-100/80 sm:text-lg">
          Online bookings, staff calendars, PDF invoices, payments and automated confirmations, reminders and reports,
          built for salons, barbershops, tutors, repair shops and consultants.
        </motion.p>
        <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.4 }}
          className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button asChild size="lg" variant="glow" className="w-full sm:w-auto">
            <Link to={session ? "/app" : "/login?next=/onboarding"}>{session ? "Go to dashboard" : "Start free with Google"} <ArrowRight /></Link>
          </Button>
          <Button asChild size="lg" variant="ghost" className="w-full text-white glass hover:bg-white/15 hover:text-white sm:w-auto">
            <a href="#automation">See the automation <Workflow /></a>
          </Button>
        </motion.div>
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 }}
          className="mx-auto mt-10 flex max-w-xl flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-indigo-100/70">
          {["No credit card", "Multi-tenant & isolated", "Real emails via Resend", "Free tier friendly"].map((t) => (
            <span key={t} className="flex items-center gap-1.5"><CheckCircle2 className="size-3.5 text-emerald-300" />{t}</span>
          ))}
        </motion.div>
      </div>
      <FloatingCard className="top-[54%] left-[3%] xl:left-[5%]" icon={CalendarCheck2} title="New booking · Haircut" sub="Today 3:30 PM · confirmation sent" tone="bg-gradient-to-br from-indigo-500 to-violet-600" delay={0.9} />
      <FloatingCard className="top-[46%] right-[3%] xl:right-[5%]" icon={Receipt} title="INV-2026-00042 paid" sub="₹1,250 recorded · UPI" tone="bg-gradient-to-br from-emerald-500 to-teal-600" delay={1.2} />
      <FloatingCard className="top-[68%] right-[8%] xl:right-[12%]" icon={BellRing} title="Reminder delivered" sub="24h before · via Resend" tone="bg-gradient-to-br from-amber-500 to-orange-600" delay={1.5} />
      <div className="absolute inset-x-0 bottom-0 z-10 h-24 bg-gradient-to-t from-background to-transparent" />
    </section>
  );
}

const FEATURES = [
  { icon: CalendarCheck2, title: "Online booking page", text: "A public page per business with live availability. Double bookings are blocked by a PostgreSQL exclusion constraint." },
  { icon: Users, title: "Staff & permissions", text: "Invite staff by email. Choose who can see billing or record payments. Enforced in the database, not just the UI." },
  { icon: FileText, title: "PDF invoices", text: "Generated server-side, stored in private cloud storage and shared through expiring signed links." },
  { icon: CreditCard, title: "Payments & balances", text: "Record cash, UPI, card or bank payments. Totals and statuses are computed by the server, never trusted from the browser." },
  { icon: BellRing, title: "Automated emails", text: "Confirmations, 24h and 1h reminders, cancellations, reschedules, invoices and overdue follow-ups, all sent for real." },
  { icon: BarChart3, title: "Analytics", text: "Revenue collected vs. invoiced, outstanding and overdue, service performance and monthly trends." },
  { icon: Globe2, title: "Timezone-aware", text: "Every business has its own timezone. Slots, reminders and daily reports respect local time." },
  { icon: ShieldCheck, title: "Tenant isolation", text: "Row Level Security on every table and storage object. Changing an ID in the URL reveals nothing." },
];

const WORKFLOWS = [
  { icon: Mail, name: "Appointment confirmation", trigger: "Database trigger on new booking → pg_net → Edge Function", fn: "send-appointment-confirmation" },
  { icon: Timer, name: "24h & 1h reminders", trigger: "Supabase Cron · every 15 minutes", fn: "send-appointment-reminder" },
  { icon: Receipt, name: "Invoice generation & delivery", trigger: "Appointment marked completed → PDF → Storage → email", fn: "generate-and-send-invoice" },
  { icon: Clock, name: "Overdue payment follow-up", trigger: "Supabase Cron · daily per business-local time", fn: "send-overdue-payment-reminder" },
  { icon: BarChart3, name: "Daily business report", trigger: "Supabase Cron · at each owner's configured local time", fn: "send-daily-business-report" },
  { icon: ServerCog, name: "Error monitoring", trigger: "Failed function, cron job or bounced email → admin alert", fn: "handle-automation-errors" },
];

const CLOUD = [
  { icon: CloudCog, t: "SaaS", d: "One multi-tenant app serves every business over the web; nothing to install." },
  { icon: Database, t: "Cloud platform (PaaS)", d: "Supabase: managed PostgreSQL, Auth, Storage, Edge Functions and Cron." },
  { icon: Network, t: "Cloud infrastructure", d: "Global CDN (Cloudflare Pages) + serverless edge compute (Deno)." },
  { icon: KeyRound, t: "Security", d: "Google OAuth, JWT sessions, RLS, private buckets, Vault secrets, signed webhooks." },
  { icon: Globe2, t: "Web APIs", d: "Auto-generated REST (PostgREST), RPC functions and the Resend email API." },
  { icon: HardDrive, t: "Cloud storage", d: "Invoice PDFs in a private bucket, served by short-lived signed URLs." },
  { icon: Users, t: "Cloud collaboration", d: "Owners and staff work on the same live data with per-role permissions." },
  { icon: Lock, t: "Standards", d: "HTTPS/TLS, OAuth 2.0 + PKCE, JWT, JSON, SMTP/HTML email, Svix webhook signatures." },
];

function Plans() {
  const { data } = useQuery(async () => {
    const { data, error } = await supabase.from("plan_limits").select("*").order("price_minor");
    if (error) throw error;
    return data as { plan: string; display_name: string; max_staff: number; max_services: number; max_appointments_per_month: number; price_minor: number; features: Record<string, boolean> }[];
  }, []);
  const plans = data ?? [];
  return (
    <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-2">
      {plans.map((p) => {
        const pro = p.plan === "pro";
        return (
          <motion.div key={p.plan} {...reveal} className={cn("relative rounded-3xl border p-8", pro ? "border-indigo-400/60 bg-gradient-to-b from-indigo-950 to-slate-950 text-white shadow-2xl shadow-indigo-500/20" : "bg-white")}>
            {pro && <span className="absolute -top-3 right-8 rounded-full bg-gradient-to-r from-indigo-500 to-cyan-500 px-3 py-1 text-xs font-semibold text-white">Most popular</span>}
            <h3 className="text-xl font-bold">{p.display_name}</h3>
            <div className="mt-4 flex items-end gap-1">
              <span className="font-display text-5xl font-bold">{p.price_minor ? money(p.price_minor, "INR").replace(/\.00$/, "") : "₹0"}</span>
              <span className={cn("mb-2 text-sm", pro ? "text-indigo-200" : "text-muted-foreground")}>/ month</span>
            </div>
            <ul className={cn("mt-6 space-y-3 text-sm", pro ? "text-indigo-100" : "text-slate-600")}>
              {[`Up to ${p.max_staff} team members`, `Up to ${p.max_services} services`, `${p.max_appointments_per_month.toLocaleString("en-IN")} appointments / month`,
                "Booking page, confirmations & reminders", "PDF invoices & payment tracking",
                p.features.overdue_followups ? "Automated overdue follow-ups" : null, p.features.daily_report ? "Daily business report email" : null]
                .filter(Boolean).map((f) => <li key={f} className="flex gap-2"><CheckCircle2 className={cn("mt-0.5 size-4 shrink-0", pro ? "text-cyan-300" : "text-emerald-500")} />{f}</li>)}
            </ul>
            <Button asChild className="mt-8 w-full" size="lg" variant={pro ? "glow" : "outline"}>
              <Link to="/login?next=/onboarding">{pro ? "Start 14-day Pro trial" : "Start free"}</Link>
            </Button>
          </motion.div>
        );
      })}
      {plans.length > 0 && (
        <p className="text-center text-xs text-muted-foreground md:col-span-2">
          Pro starts as a trial. Online subscription payments are not live until a payment gateway is integrated and tested.
        </p>
      )}
    </div>
  );
}

export default function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <Hero />

      <section className="relative z-10 -mt-6 px-5">
        <motion.div {...reveal} className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-10 gap-y-4 rounded-2xl border bg-white/80 px-6 py-5 text-sm text-slate-500 shadow-sm backdrop-blur">
          <span className="font-medium text-slate-700">Built for</span>
          {[[Scissors, "Salons & barbers"], [GraduationCap, "Tutors"], [Wrench, "Repair shops"], [Briefcase, "Consultants"], [Building2, "Studios & clinics"]].map(([I, t]) => {
            const Icon = I as typeof Scissors;
            return <span key={t as string} className="flex items-center gap-2"><Icon className="size-4 text-indigo-500" />{t as string}</span>;
          })}
        </motion.div>
      </section>

      <section id="features" className="mx-auto max-w-6xl px-5 py-24">
        <motion.div {...reveal} className="mx-auto mb-14 max-w-2xl text-center">
          <p className="text-sm font-semibold text-indigo-600">Everything in one place</p>
          <h2 className="mt-2 text-3xl font-bold md:text-4xl">From first booking to final payment</h2>
          <p className="mt-4 text-muted-foreground">A complete appointment and billing system that is secure by design and automated end-to-end.</p>
        </motion.div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f, i) => (
            <motion.div key={f.title} {...reveal} transition={{ ...reveal.transition, delay: i * 0.05 }}
              className="group rounded-2xl border bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-xl hover:shadow-indigo-500/10">
              <span className="grid size-11 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 text-white shadow-lg shadow-indigo-500/30 transition group-hover:scale-110">
                <f.icon className="size-5" />
              </span>
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
            </motion.div>
          ))}
        </div>
      </section>

      <section id="automation" className="relative overflow-hidden bg-[#070a1f] py-24 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_0%,rgba(99,102,241,.25),transparent)]" />
        <div className="relative mx-auto max-w-6xl px-5">
          <motion.div {...reveal} className="mx-auto mb-14 max-w-2xl text-center">
            <p className="text-sm font-semibold text-cyan-300">Native cloud automation, no n8n or Zapier</p>
            <h2 className="mt-2 text-3xl font-bold md:text-4xl">Six workflows running on Supabase</h2>
            <p className="mt-4 text-indigo-100/70">PostgreSQL triggers and Supabase Cron hand work to Deno Edge Functions, which send real email through Resend. Everything is idempotent, retried with backoff and logged.</p>
          </motion.div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {WORKFLOWS.map((w, i) => (
              <motion.div key={w.fn} {...reveal} transition={{ ...reveal.transition, delay: i * 0.06 }} className="rounded-2xl p-6 glass">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-white/10"><w.icon className="size-5 text-cyan-300" /></span>
                  <h3 className="font-semibold">{w.name}</h3>
                </div>
                <p className="mt-3 text-sm text-indigo-100/75">{w.trigger}</p>
                <code className="mt-4 inline-block rounded-md bg-black/30 px-2 py-1 text-xs text-cyan-200">{w.fn}</code>
              </motion.div>
            ))}
          </div>
          <motion.div {...reveal} className="mt-10 grid gap-3 rounded-2xl p-5 text-sm glass md:grid-cols-4">
            {[["Exactly-once", "Unique dedupe keys + idempotency keys at Resend"], ["Safe retries", "Exponential backoff, 5 attempts, then admin alert"],
              ["Honest status", "'Accepted' ≠ delivered; webhooks confirm delivery"], ["Privacy", "Secrets in Vault; logs scrubbed of personal data"]].map(([a, b]) => (
              <div key={a}><div className="font-semibold text-white">{a}</div><div className="text-indigo-100/70">{b}</div></div>
            ))}
          </motion.div>
        </div>
      </section>

      <section id="cloud" className="mx-auto max-w-6xl px-5 py-24">
        <motion.div {...reveal} className="mx-auto mb-14 max-w-2xl text-center">
          <p className="text-sm font-semibold text-indigo-600">Cloud Computing · Unit III: Access to Cloud</p>
          <h2 className="mt-2 text-3xl font-bold md:text-4xl">How LocalBiz Cloud uses the cloud</h2>
        </motion.div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CLOUD.map((c, i) => (
            <motion.div key={c.t} {...reveal} transition={{ ...reveal.transition, delay: i * 0.04 }} className="rounded-2xl border bg-gradient-to-br from-white to-indigo-50/60 p-5">
              <c.icon className="size-6 text-indigo-600" />
              <h3 className="mt-3 font-semibold">{c.t}</h3>
              <p className="mt-1.5 text-sm text-muted-foreground">{c.d}</p>
            </motion.div>
          ))}
        </div>
      </section>

      <section id="pricing" className="bg-gradient-to-b from-indigo-50/60 to-background px-5 py-24">
        <motion.div {...reveal} className="mx-auto mb-12 max-w-2xl text-center">
          <h2 className="text-3xl font-bold md:text-4xl">Simple plans that grow with you</h2>
          <p className="mt-3 text-muted-foreground">Limits are enforced by the database for every business.</p>
        </motion.div>
        <Plans />
      </section>

      <section className="relative isolate mx-5 mb-10 overflow-hidden rounded-3xl md:mx-auto md:max-w-6xl">
        <Skyline intensity="soft" />
        <div className="relative z-10 px-6 py-20 text-center">
          <h2 className="text-3xl font-bold text-white md:text-5xl">Open for business, 24/7.</h2>
          <p className="mx-auto mt-4 max-w-xl text-indigo-100/80">Set up your business in under two minutes and share your booking link today.</p>
          <Button asChild size="lg" variant="glow" className="mt-8"><Link to="/login?next=/onboarding">Create your business <ArrowRight /></Link></Button>
        </div>
      </section>

      <footer className="border-t py-10 text-sm text-muted-foreground">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 md:flex-row">
          <Logo />
          <p>Supabase · Cloudflare Pages · Resend · React. A Cloud Computing course project.</p>
          <p>© {new Date().getFullYear()} LocalBiz Cloud</p>
        </div>
      </footer>
    </div>
  );
}
