import { motion } from "framer-motion";
import {
  ArrowRight, BarChart3, BellRing, Briefcase, Building2, CalendarCheck2, CheckCircle2, Clock, CloudCog, CreditCard, Database,
  FileText, Globe2, GraduationCap, HardDrive, Heart, KeyRound, Link2, Lock, Mail, Menu, Network, Receipt, Scissors, ServerCog,
  ShieldCheck, Sparkles, Star, Store, Timer, Users, Wrench, X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Logo } from "@/components/layout/Logo";
import { Button } from "@/components/ui/button";
import { useQuery } from "@/hooks/use-query";
import { useAuth } from "@/lib/auth";
import { money } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const reveal = {
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.55, ease: [0.2, 0.8, 0.2, 1] as const },
};

function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-xs font-bold tracking-[0.16em] text-clay-600 uppercase", className)}>{children}</p>;
}

function SectionHead({ eyebrow, title, text, className }: { eyebrow: string; title: React.ReactNode; text?: string; className?: string }) {
  return (
    <motion.div {...reveal} className={cn("mx-auto mb-12 max-w-2xl text-center", className)}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="mt-3 text-3xl font-semibold text-ink md:text-[2.75rem] md:leading-[1.1]">{title}</h2>
      {text && <p className="mt-4 text-lg text-muted-foreground">{text}</p>}
    </motion.div>
  );
}

function Nav() {
  const { session } = useAuth();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const links = [["How it works", "#how"], ["Features", "#features"], ["Automation", "#automation"], ["Pricing", "#pricing"]];
  return (
    <header className={cn("sticky top-0 z-40 transition-all duration-300", scrolled ? "border-b border-border/70 bg-cream/85 backdrop-blur-lg" : "bg-transparent")}>
      <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between px-5">
        <Logo />
        <nav className="hidden items-center gap-8 text-[15px] font-medium text-stone-600 md:flex">
          {links.map(([l, h]) => <a key={h} href={h} className="transition hover:text-clay-700">{l}</a>)}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          {session ? (
            <Button asChild variant="glow"><Link to="/app">Open dashboard <ArrowRight /></Link></Button>
          ) : (
            <>
              <Button asChild variant="ghost"><Link to="/login">Sign in</Link></Button>
              <Button asChild variant="glow"><Link to="/login?next=/onboarding">Start free</Link></Button>
            </>
          )}
        </div>
        <button className="rounded-full p-2 text-ink hover:bg-sand md:hidden cursor-pointer" onClick={() => setOpen((v) => !v)} aria-label="Menu" aria-expanded={open}>
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>
      {open && (
        <div className="mx-4 mb-3 grid gap-1 rounded-3xl border bg-card p-3 shadow-lg md:hidden">
          {links.map(([l, h]) => <a key={h} href={h} onClick={() => setOpen(false)} className="rounded-xl px-3 py-2.5 font-medium text-stone-700 hover:bg-sand">{l}</a>)}
          <Button asChild variant="glow" className="mt-1"><Link to={session ? "/app" : "/login"}>{session ? "Open dashboard" : "Sign in with Google"}</Link></Button>
        </div>
      )}
    </header>
  );
}

function FloatChip({ className, icon: Icon, title, sub, tone, delay }: { className: string; icon: typeof Mail; title: string; sub: string; tone: string; delay: number }) {
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.6 }} className={cn("absolute", className)}>
      <div className="lb-float flex items-center gap-3 rounded-2xl border border-border/60 bg-card/95 py-2.5 pr-4 pl-2.5 shadow-[0_12px_32px_-12px_rgb(43_34_29/.3)] backdrop-blur" style={{ animationDelay: `${delay}s` }}>
        <span className={cn("grid size-10 place-items-center rounded-xl", tone)}><Icon className="size-5" /></span>
        <div>
          <div className="text-sm font-semibold text-ink">{title}</div>
          <div className="text-xs text-muted-foreground">{sub}</div>
        </div>
      </div>
    </motion.div>
  );
}

function Hero() {
  const { session } = useAuth();
  return (
    <section className="relative overflow-hidden">
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 pt-10 pb-20 md:pt-16 lg:grid-cols-[1.05fr_1fr] lg:pb-28">
        <div>
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
            className="inline-flex items-center gap-2 rounded-full border border-clay-200 bg-clay-50 px-3.5 py-1.5 text-sm font-medium text-clay-800">
            <Heart className="size-3.5 fill-clay-500 text-clay-500" /> Made for the shops on your street
          </motion.div>
          <motion.h1 initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.05 }}
            className="mt-6 text-[2.75rem] leading-[1.04] font-semibold text-ink sm:text-6xl lg:text-[4.25rem]">
            Run your shop, <span className="italic text-clay-600"><span className="squiggle">not</span> your calendar.</span>
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.12 }}
            className="mt-6 max-w-xl text-lg leading-relaxed text-stone-600">
            Online bookings, friendly reminders, PDF invoices and payments in one simple place,
            for salons, barbers, tutors, repair shops and consultants.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.2 }}
            className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg" variant="glow">
              <Link to={session ? "/app" : "/login?next=/onboarding"}>{session ? "Go to dashboard" : "Start free with Google"} <ArrowRight /></Link>
            </Button>
            <Button asChild size="lg" variant="outline"><a href="#how">See how it works</a></Button>
          </motion.div>
          <motion.ul initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35 }}
            className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-stone-600">
            {["No credit card", "Set up in 2 minutes", "Real email reminders"].map((t) => (
              <li key={t} className="flex items-center gap-1.5"><CheckCircle2 className="size-4 text-teal-600" />{t}</li>
            ))}
          </motion.ul>
        </div>

        <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.7, delay: 0.1 }}
          className="relative mx-auto w-full max-w-[520px]">
          <div className="absolute -inset-4 -z-10 rotate-3 rounded-[3rem] bg-sand" />
          <div className="absolute -right-6 -bottom-6 -z-10 size-40 rounded-full bg-clay-200/70" />
          <div className="absolute -top-5 -left-5 -z-10 size-24 rounded-full bg-teal-100" />
          <div className="overflow-hidden rounded-[2.5rem] border-[6px] border-card shadow-[0_30px_60px_-24px_rgb(43_34_29/.45)]">
            <img src="/images/biz-salon.webp" alt="A stylist at work in a small salon" className="aspect-[4/5] w-full object-cover" />
          </div>
          <FloatChip className="top-10 -left-6 sm:-left-14" icon={CalendarCheck2} title="New booking · Haircut" sub="Today 3:30 PM · confirmed"
            tone="bg-clay-100 text-clay-700" delay={0.5} />
          <FloatChip className="top-[46%] -right-3 sm:-right-10" icon={Receipt} title="Invoice paid" sub="₹1,250 · UPI" tone="bg-teal-100 text-teal-700" delay={0.75} />
          <FloatChip className="bottom-10 -left-4 sm:-left-10" icon={BellRing} title="Reminder sent" sub="24 hours before" tone="bg-amber-100 text-amber-700" delay={1} />
        </motion.div>
      </div>
    </section>
  );
}

const KINDS: [typeof Scissors, string][] = [
  [Scissors, "Hair salons"], [Scissors, "Barbershops"], [GraduationCap, "Tutors & coaching"], [Wrench, "Phone & laptop repair"],
  [Briefcase, "Consultants"], [Building2, "Studios & clinics"], [Sparkles, "Spas & beauty"], [Store, "Any appointment business"],
];

function KindsStrip() {
  return (
    <section className="border-y border-border/70 bg-card/60 py-5">
      <div className="overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]">
        <div className="lb-marquee flex w-max gap-3">
          {[0, 1].map((dup) => (
            <div key={dup} className="flex gap-3" aria-hidden={dup === 1}>
              {KINDS.map(([Icon, t]) => (
                <span key={t} className="flex shrink-0 items-center gap-2 rounded-full border border-border bg-cream px-4 py-2 text-sm font-medium text-stone-700">
                  <Icon className="size-4 text-clay-600" />{t}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const STEPS = [
  { icon: Store, title: "Set up your business", text: "Add your services, prices, team and opening hours. It takes about two minutes." },
  { icon: Link2, title: "Share your booking link", text: "Customers pick a service and a free slot on your own page, any time of day." },
  { icon: Sparkles, title: "Let the busywork run itself", text: "Confirmations, reminders, invoices and payment follow-ups go out automatically." },
];

function HowItWorks() {
  return (
    <section id="how" className="mx-auto max-w-6xl scroll-mt-24 px-5 py-24">
      <SectionHead eyebrow="How it works" title={<>Up and running <span className="italic text-clay-600">before lunch</span></>} />
      <div className="grid gap-6 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <motion.div key={s.title} {...reveal} transition={{ ...reveal.transition, delay: i * 0.08 }}
            className="relative rounded-3xl border bg-card p-7">
            <span className="absolute top-6 right-7 font-display text-6xl font-semibold text-clay-100">{i + 1}</span>
            <span className="relative grid size-12 place-items-center rounded-2xl bg-clay-600 text-cream"><s.icon className="size-6" /></span>
            <h3 className="relative mt-6 text-xl font-semibold text-ink">{s.title}</h3>
            <p className="relative mt-2 leading-relaxed text-muted-foreground">{s.text}</p>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

const SHOWCASE = [
  { img: "/images/biz-barber.webp", title: "Barbershops", line: "Fade + beard · 30 min · ₹399" },
  { img: "/images/biz-tutor.webp", title: "Tutors & coaching", line: "Maths session · 60 min · ₹800" },
  { img: "/images/biz-repair.webp", title: "Repair shops", line: "Screen replacement · ₹2,499" },
  { img: "/images/biz-consultant.webp", title: "Studios & consultants", line: "Strategy call · 30 min · ₹1,500" },
];

function Showcase() {
  return (
    <section className="bg-sand/70 py-24">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHead eyebrow="Who it's for" title={<>If you book it by the hour, <span className="italic text-clay-600">we've got you</span></>}
          text="LocalBiz Cloud runs the calendar, the reminders and the invoices, so you can look after your customers." />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {SHOWCASE.map((s, i) => (
            <motion.figure key={s.title} {...reveal} transition={{ ...reveal.transition, delay: i * 0.07 }}
              className="group overflow-hidden rounded-3xl border bg-card p-2.5">
              <div className="overflow-hidden rounded-[1.25rem]">
                <img src={s.img} alt={s.title} loading="lazy" className="aspect-[4/5] w-full object-cover transition duration-700 group-hover:scale-105" />
              </div>
              <figcaption className="px-2.5 pt-4 pb-2">
                <p className="font-display text-lg font-semibold text-ink">{s.title}</p>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground"><CalendarCheck2 className="size-4 text-teal-600" />{s.line}</p>
              </figcaption>
            </motion.figure>
          ))}
        </div>
      </div>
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

function Features() {
  return (
    <section id="features" className="mx-auto max-w-6xl scroll-mt-24 px-5 py-24">
      <SectionHead eyebrow="Everything in one place" title="From first booking to final payment"
        text="A complete appointment and billing system that is secure by design and automated end to end." />
      <div className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((f, i) => (
          <motion.div key={f.title} {...reveal} transition={{ ...reveal.transition, delay: (i % 4) * 0.05 }}>
            <span className="grid size-12 place-items-center rounded-2xl bg-clay-100 text-clay-700"><f.icon className="size-6" /></span>
            <h3 className="mt-5 text-lg font-semibold text-ink">{f.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{f.text}</p>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

const WORKFLOWS = [
  { icon: Mail, name: "Appointment confirmation", trigger: "Database trigger on new booking → pg_net → Edge Function", fn: "send-appointment-confirmation" },
  { icon: Timer, name: "24h & 1h reminders", trigger: "Supabase Cron · every 15 minutes", fn: "send-appointment-reminder" },
  { icon: Receipt, name: "Invoice generation & delivery", trigger: "Appointment marked completed → PDF → Storage → email", fn: "generate-and-send-invoice" },
  { icon: Clock, name: "Overdue payment follow-up", trigger: "Supabase Cron · daily per business-local time", fn: "send-overdue-payment-reminder" },
  { icon: BarChart3, name: "Daily business report", trigger: "Supabase Cron · at each owner's configured local time", fn: "send-daily-business-report" },
  { icon: ServerCog, name: "Error monitoring", trigger: "Failed function, cron job or bounced email → admin alert", fn: "handle-automation-errors" },
];

function Automation() {
  return (
    <section id="automation" className="scroll-mt-16 px-3 md:px-5">
      <div className="mx-auto max-w-6xl rounded-[2.5rem] bg-forest px-5 py-20 text-cream md:px-12">
        <motion.div {...reveal} className="mx-auto mb-12 max-w-2xl text-center">
          <Eyebrow className="text-clay-300">Native cloud automation · no n8n or Zapier</Eyebrow>
          <h2 className="mt-3 text-3xl font-semibold md:text-[2.75rem] md:leading-[1.1]">Six helpers that never take a day off</h2>
          <p className="mt-4 text-lg text-cream/70">PostgreSQL triggers and Supabase Cron hand work to Deno Edge Functions, which send real email through Resend. Everything is idempotent, retried with backoff and logged.</p>
        </motion.div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {WORKFLOWS.map((w, i) => (
            <motion.div key={w.fn} {...reveal} transition={{ ...reveal.transition, delay: i * 0.05 }}
              className="rounded-3xl border border-cream/10 bg-cream/[0.06] p-6">
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-clay-500 text-cream"><w.icon className="size-5" /></span>
                <h3 className="font-sans text-base font-semibold tracking-normal">{w.name}</h3>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-cream/70">{w.trigger}</p>
              <code className="mt-4 inline-block rounded-lg bg-black/25 px-2 py-1 text-xs text-clay-200">{w.fn}</code>
            </motion.div>
          ))}
        </div>
        <motion.div {...reveal} className="mt-8 grid gap-6 border-t border-cream/10 pt-8 text-sm sm:grid-cols-2 md:grid-cols-4">
          {[["Exactly-once", "Unique dedupe keys + idempotency keys at Resend"], ["Safe retries", "Exponential backoff, 5 attempts, then admin alert"],
            ["Honest status", "'Accepted' ≠ delivered; webhooks confirm delivery"], ["Privacy", "Secrets in Vault; logs scrubbed of personal data"]].map(([a, b]) => (
            <div key={a}><div className="font-semibold text-cream">{a}</div><div className="mt-1 text-cream/65">{b}</div></div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}

const STATS = [
  { n: "24/7", label: "Online booking, even while you sleep" },
  { n: "6", label: "Automated email workflows" },
  { n: "100%", label: "Tables protected by Row Level Security" },
  { n: "0", label: "Double bookings: blocked by the database" },
];

function Stats() {
  return (
    <section className="mx-auto max-w-6xl px-5 pt-24">
      <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
        {STATS.map((s, i) => (
          <motion.div key={s.label} {...reveal} transition={{ ...reveal.transition, delay: i * 0.06 }} className="border-l-2 border-clay-300 pl-5">
            <div className="font-display text-5xl font-semibold text-clay-600">{s.n}</div>
            <p className="mt-2 text-sm text-muted-foreground">{s.label}</p>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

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

function Cloud() {
  return (
    <section id="cloud" className="mx-auto max-w-6xl scroll-mt-24 px-5 py-24">
      <SectionHead eyebrow="Cloud Computing · Unit III: Access to Cloud" title="How LocalBiz Cloud uses the cloud" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {CLOUD.map((c, i) => (
          <motion.div key={c.t} {...reveal} transition={{ ...reveal.transition, delay: (i % 4) * 0.04 }} className="rounded-3xl border bg-card p-6">
            <span className="grid size-10 place-items-center rounded-xl bg-teal-50 text-teal-700"><c.icon className="size-5" /></span>
            <h3 className="mt-4 font-sans text-base font-semibold tracking-normal text-ink">{c.t}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{c.d}</p>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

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
          <motion.div key={p.plan} {...reveal}
            className={cn("relative rounded-[2rem] border p-8", pro ? "border-clay-300 bg-card shadow-[0_24px_48px_-24px_rgb(189_77_43/.45)] ring-1 ring-clay-200" : "bg-card/70")}>
            {pro && <span className="absolute -top-3.5 right-8 flex items-center gap-1 rounded-full bg-clay-600 px-3 py-1 text-xs font-semibold text-cream"><Star className="size-3 fill-cream" /> Most popular</span>}
            <h3 className="text-2xl font-semibold text-ink">{p.display_name}</h3>
            <div className="mt-4 flex items-end gap-1">
              <span className="font-display text-5xl font-semibold text-ink">{p.price_minor ? money(p.price_minor, "INR").replace(/\.00$/, "") : "₹0"}</span>
              <span className="mb-2 text-sm text-muted-foreground">/ month</span>
            </div>
            <ul className="mt-6 space-y-3 text-[15px] text-stone-700">
              {[`Up to ${p.max_staff} team members`, `Up to ${p.max_services} services`, `${p.max_appointments_per_month.toLocaleString("en-IN")} appointments / month`,
                "Booking page, confirmations & reminders", "PDF invoices & payment tracking",
                p.features.overdue_followups ? "Automated overdue follow-ups" : null, p.features.daily_report ? "Daily business report email" : null]
                .filter(Boolean).map((f) => <li key={f} className="flex gap-2.5"><CheckCircle2 className={cn("mt-0.5 size-[18px] shrink-0", pro ? "text-clay-600" : "text-teal-600")} />{f}</li>)}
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
    <div className="bg-warm min-h-screen">
      <Nav />
      <Hero />
      <KindsStrip />
      <HowItWorks />
      <Showcase />
      <Features />
      <Automation />
      <Stats />
      <Cloud />

      <section id="pricing" className="scroll-mt-24 bg-sand/70 px-5 py-24">
        <SectionHead eyebrow="Pricing" title="Simple plans that grow with you" text="Limits are enforced by the database for every business." />
        <Plans />
      </section>

      <section className="px-3 py-20 md:px-5">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2.5rem] bg-clay-600 px-6 py-16 text-center text-cream md:py-20">
          <div className="absolute -top-16 -left-16 size-56 rounded-full bg-clay-500/60" />
          <div className="absolute -right-10 -bottom-20 size-64 rounded-full bg-clay-700/50" />
          <div className="relative">
            <h2 className="text-4xl font-semibold md:text-5xl">Open for bookings, <span className="italic">24/7.</span></h2>
            <p className="mx-auto mt-4 max-w-xl text-lg text-cream/85">Set up your business in under two minutes and share your booking link today.</p>
            <Button asChild size="lg" className="mt-8 bg-cream text-clay-800 shadow-lg hover:bg-white"><Link to="/login?next=/onboarding">Create your business <ArrowRight /></Link></Button>
          </div>
        </div>
      </section>

      <footer className="border-t border-border/70 py-10 text-sm text-muted-foreground">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 text-center md:flex-row md:text-left">
          <Logo />
          <p>Supabase · Cloudflare Pages · Resend · React. A Cloud Computing course project. Photos: <a className="underline-offset-2 hover:underline" href="https://unsplash.com/license" target="_blank" rel="noreferrer">Unsplash</a></p>
          <p>© {new Date().getFullYear()} LocalBiz Cloud</p>
        </div>
      </footer>
    </div>
  );
}
