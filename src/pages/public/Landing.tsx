import { motion, useScroll, useTransform } from "framer-motion";
import {
  ArrowRight, BarChart3, BellRing, Briefcase, CalendarCheck2, CheckCircle2, ChevronDown, Clock, CloudCog, Database,
  FileText, Globe2, GraduationCap, HardDrive, KeyRound, Lock, Mail, Menu, Network, Receipt, Scissors, ServerCog,
  ShieldCheck, Sparkles, Store, Timer, Users, Wrench, X, Zap,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ProductPreview } from "@/components/landing/ProductPreview";
import { Logo } from "@/components/layout/Logo";
import { Button } from "@/components/ui/button";
import { useQuery } from "@/hooks/use-query";
import { spotlightHandlers } from "@/hooks/use-spotlight";
import { useAuth } from "@/lib/auth";
import { money } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const reveal = {
  initial: { opacity: 0, y: 24, filter: "blur(6px)" },
  whileInView: { opacity: 1, y: 0, filter: "blur(0px)" },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.6, ease: [0.2, 0.8, 0.2, 1] as const },
};

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="mx-auto mb-4 flex w-fit items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs font-medium text-violet-200">
      <Sparkles className="size-3.5 text-fuchsia-300" /> {children}
    </p>
  );
}

function SectionHead({ eyebrow, title, text }: { eyebrow: string; title: React.ReactNode; text?: string }) {
  return (
    <motion.div {...reveal} className="mx-auto mb-14 max-w-2xl text-center">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="text-4xl font-semibold text-white md:text-5xl">{title}</h2>
      {text && <p className="mt-4 text-lg text-white/55">{text}</p>}
    </motion.div>
  );
}

// ------------------------------------------------------------------ Nav
function Nav() {
  const { session } = useAuth();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 20);
    on(); window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const links: [string, string][] = [["Features", "#features"], ["How it works", "#how"], ["Automation", "#automation"], ["Pricing", "#pricing"], ["FAQ", "#faq"]];
  return (
    <header className="fixed inset-x-0 top-0 z-50 px-3 pt-3">
      <div className={cn("mx-auto flex max-w-6xl items-center justify-between rounded-2xl px-4 py-2.5 transition-all duration-300 md:px-5",
        scrolled ? "glass shadow-[0_10px_40px_-12px_rgb(0_0_0/.8)]" : "border border-transparent")}>
        <Logo />
        <nav className="hidden items-center gap-1 text-sm md:flex">
          {links.map(([l, h]) => <a key={h} href={h} className="rounded-full px-3 py-1.5 text-white/60 transition hover:bg-white/[0.06] hover:text-white">{l}</a>)}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          {session ? (
            <Button asChild variant="glow"><Link to="/app">Open dashboard <ArrowRight /></Link></Button>
          ) : (
            <>
              <Button asChild variant="ghost"><Link to="/login">Sign in</Link></Button>
              <Button asChild variant="glow"><Link to="/login?next=/onboarding">Start free <ArrowRight /></Link></Button>
            </>
          )}
        </div>
        <button className="rounded-lg p-2 text-white md:hidden cursor-pointer" onClick={() => setOpen((v) => !v)} aria-label="Menu" aria-expanded={open}>
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>
      {open && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="glass mx-auto mt-2 grid max-w-6xl gap-1 rounded-2xl p-3 md:hidden">
          {links.map(([l, h]) => <a key={h} href={h} onClick={() => setOpen(false)} className="rounded-xl px-3 py-2.5 text-white/80 hover:bg-white/[0.06]">{l}</a>)}
          <Button asChild variant="glow" className="mt-1"><Link to={session ? "/app" : "/login?next=/onboarding"}>{session ? "Open dashboard" : "Start free with Google"}</Link></Button>
        </motion.div>
      )}
    </header>
  );
}

// ------------------------------------------------------------------ Hero
function Hero() {
  const { session } = useAuth();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "start 30%"] });
  const rotateX = useTransform(scrollYProgress, [0, 1], [22, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [0.92, 1]);
  const [spot, setSpot] = useState({ x: 50, y: 30 });
  const words = ["Run", "your", "local", "business"];

  return (
    <section className="relative isolate overflow-hidden pt-32 pb-24 md:pt-40"
      onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setSpot({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }); }}>
      {/* background layers */}
      <div className="absolute inset-0 -z-10 bg-neon" />
      <div className="absolute inset-0 -z-10 bg-grid" />
      <div className="lb-aurora absolute -top-40 left-1/2 -z-10 h-[38rem] w-[60rem] -translate-x-1/2 rounded-full bg-[conic-gradient(from_180deg_at_50%_50%,#7c3aed_0deg,#c026d3_120deg,#0891b2_240deg,#7c3aed_360deg)] opacity-25 blur-[120px]" />
      <div className="pointer-events-none absolute inset-0 -z-10 transition-[background] duration-300"
        style={{ background: `radial-gradient(600px circle at ${spot.x}% ${spot.y}%, rgb(167 139 250 / .12), transparent 45%)` }} />

      <div className="mx-auto max-w-6xl px-5 text-center">
        <motion.a href="#automation" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
          className="group mx-auto mb-8 flex w-fit items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] py-1 pr-3 pl-1 text-xs text-white/70 backdrop-blur transition hover:border-violet-400/40">
          <span className="rounded-full bg-[linear-gradient(90deg,#8b5cf6,#d946ef)] px-2 py-0.5 font-semibold text-white">New</span>
          Fully automated emails, invoices & reminders
          <ArrowRight className="size-3.5 transition group-hover:translate-x-0.5" />
        </motion.a>

        <h1 className="mx-auto max-w-5xl text-5xl leading-[1.02] font-semibold text-white sm:text-7xl md:text-[5.5rem]">
          {words.map((w, i) => (
            <motion.span key={w} className="mr-[0.22em] inline-block" initial={{ opacity: 0, y: 40, filter: "blur(12px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.7, delay: 0.1 + i * 0.08, ease: [0.2, 0.8, 0.2, 1] }}>{w}</motion.span>
          ))}
          <br />
          <motion.span className="text-neon inline-block pb-2" initial={{ opacity: 0, y: 40, filter: "blur(12px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.8, delay: 0.45 }}>on autopilot.</motion.span>
        </h1>

        <motion.p initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }}
          className="mx-auto mt-7 max-w-2xl text-lg text-white/60 md:text-xl">
          Online booking, staff calendars, PDF invoices, payments and automatic emails, all in one place.
          Built for salons, barbers, tutors, repair shops and consultants.
        </motion.p>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.75 }}
          className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button asChild size="lg" variant="glow" className="w-full sm:w-auto">
            <Link to={session ? "/app" : "/login?next=/onboarding"}>{session ? "Open your dashboard" : "Start free with Google"} <ArrowRight /></Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="w-full sm:w-auto">
            <a href="#how">See how it works</a>
          </Button>
        </motion.div>
        <motion.ul initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.95 }}
          className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-white/45">
          {["Free plan, no card", "Set up in 2 minutes", "Real email delivery"].map((t) => (
            <li key={t} className="flex items-center gap-1.5"><CheckCircle2 className="size-4 text-emerald-400" />{t}</li>
          ))}
        </motion.ul>
      </div>

      {/* living product preview with scroll-driven 3D tilt */}
      <div ref={ref} className="mx-auto mt-16 max-w-5xl px-4 [perspective:1400px]">
        <motion.div style={{ rotateX, scale, transformOrigin: "center top" }} initial={{ opacity: 0, y: 60 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, delay: 0.5 }} className="relative">
          <div className="absolute -inset-x-10 -bottom-10 top-1/3 -z-10 rounded-full bg-violet-600/30 blur-[100px]" />
          <ProductPreview />
        </motion.div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ Marquee
function Marquee() {
  const items: [typeof Scissors, string][] = [[Scissors, "Hair salons"], [Scissors, "Barbershops"], [GraduationCap, "Tutors & coaching"], [Wrench, "Phone & laptop repair"],
    [Briefcase, "Consultants"], [Store, "Studios & clinics"], [Sparkles, "Spas & beauty"], [CalendarCheck2, "Any appointment business"]];
  return (
    <section className="overflow-hidden border-y border-white/[0.06] bg-white/[0.015] py-6 [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]">
      <div className="lb-marquee flex w-max gap-14">
        {[0, 1].map((dup) => (
          <div key={dup} className="flex gap-14" aria-hidden={dup === 1}>
            {items.map(([Icon, t]) => (
              <span key={t} className="flex shrink-0 items-center gap-2.5 text-base font-medium text-white/45">
                <Icon className="size-5 text-violet-300/70" /> {t}
              </span>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ Bento features
function BentoCard({ className, icon: Icon, title, text, children, delay = 0 }: {
  className?: string; icon: typeof Scissors; title: string; text: string; children?: React.ReactNode; delay?: number;
}) {
  return (
    <motion.div {...reveal} transition={{ ...reveal.transition, delay }} {...spotlightHandlers()}
      className={cn("spotlight group relative flex flex-col overflow-hidden rounded-3xl border border-white/[0.07] bg-[linear-gradient(180deg,rgb(255_255_255/.04),rgb(255_255_255/.01))] p-6 transition hover:border-violet-400/30", className)}>
      <span className="grid size-10 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-violet-300 shadow-[0_0_24px_-6px_rgb(139_92_246/.6)]">
        <Icon className="size-5" />
      </span>
      <h3 className="mt-5 text-xl font-semibold text-white">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-white/55">{text}</p>
      {children && <div className="mt-6 flex-1">{children}</div>}
    </motion.div>
  );
}

function Features() {
  return (
    <section id="features" className="mx-auto max-w-6xl scroll-mt-24 px-5 py-28">
      <SectionHead eyebrow="Everything in one place" title={<>From first booking <span className="text-neon">to final payment</span></>}
        text="Replace the notebook, the reminder texts and the invoice spreadsheet with one calm dashboard." />
      <div className="grid gap-4 md:grid-cols-3">
        <BentoCard className="md:col-span-2" icon={CalendarCheck2} title="Your own booking page" text="Customers pick a service and a genuinely free slot, any time of day. Two people can never grab the same slot.">
          <div className="flex flex-wrap gap-2">
            {["9:00", "9:30", "10:15", "11:00", "12:30", "2:00", "3:15", "4:30"].map((t, i) => (
              <motion.span key={t} initial={{ opacity: 0, scale: 0.8 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }} transition={{ delay: 0.2 + i * 0.05 }}
                className={cn("rounded-full border px-3.5 py-1.5 text-sm", i === 2 ? "border-violet-400/60 bg-violet-500/20 text-white shadow-[0_0_20px_-4px_rgb(139_92_246/.8)]" : "border-white/10 bg-white/[0.03] text-white/60")}>{t}</motion.span>
            ))}
          </div>
        </BentoCard>
        <BentoCard icon={BellRing} title="Reminders that cut no-shows" text="Automatic emails 24 hours and 1 hour before every appointment." delay={0.05}>
          <div className="space-y-2">
            {["24h before", "1h before"].map((t) => (
              <div key={t} className="flex items-center gap-2 rounded-xl bg-white/[0.03] px-3 py-2 text-xs text-white/70"><Mail className="size-3.5 text-cyan-300" /> Reminder · {t}<CheckCircle2 className="ml-auto size-3.5 text-emerald-400" /></div>
            ))}
          </div>
        </BentoCard>
        <BentoCard icon={FileText} title="PDF invoices, automatically" text="Mark a visit complete and the invoice is created, saved privately and emailed with the PDF attached." delay={0.05}>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs">
            <div className="flex justify-between text-white/50"><span>INV-2026-00042</span><span className="text-emerald-300">Paid</span></div>
            <div className="mt-2 h-1.5 w-3/4 rounded bg-white/10" /><div className="mt-1.5 h-1.5 w-1/2 rounded bg-white/10" />
            <div className="mt-3 flex justify-between font-semibold text-white"><span>Total</span><span>₹1,250.00</span></div>
          </div>
        </BentoCard>
        <BentoCard icon={BarChart3} title="Know your numbers" text="Money collected vs. invoiced, overdue payments, busiest services and monthly trends." delay={0.1}>
          <div className="flex h-24 items-end gap-2">
            {[40, 62, 48, 80, 66, 92, 74].map((h, i) => (
              <motion.div key={i} initial={{ height: 0 }} whileInView={{ height: `${h}%` }} viewport={{ once: true }} transition={{ delay: 0.2 + i * 0.07, duration: 0.6 }}
                className="flex-1 rounded-t-md bg-[linear-gradient(180deg,#a78bfa,#7c3aed40)]" />
            ))}
          </div>
        </BentoCard>
        <BentoCard icon={ShieldCheck} title="Private by design" text="Every business's data is locked away from the others by the database itself, not just the screens." delay={0.15}>
          <div className="flex items-center gap-3 rounded-xl bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-300"><Lock className="size-4" /> Row Level Security on every table</div>
        </BentoCard>
        <BentoCard className="md:col-span-3" icon={Users} title="Your whole team, one calendar" text="Invite staff by email, choose who can see billing or record payments, and set each person's working hours. Every timezone handled.">
          <div className="grid gap-2 sm:grid-cols-3">
            {[["Priya", "Stylist", "9:00 – 17:00"], ["Arjun", "Barber", "11:00 – 20:00"], ["Neha", "Tutor", "16:00 – 21:00"]].map(([n, r, h]) => (
              <div key={n} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2.5">
                <span className="grid size-8 place-items-center rounded-full bg-[linear-gradient(135deg,#8b5cf6,#22d3ee)] text-xs font-bold text-white">{n[0]}</span>
                <div className="text-xs"><p className="font-medium text-white">{n} · {r}</p><p className="text-white/45">{h}</p></div>
              </div>
            ))}
          </div>
        </BentoCard>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ Who it's for (real photos)
const SHOPS = [
  { img: "/images/biz-salon.webp", title: "Salons & beauty", line: "Blow-dry · 45 min · ₹699" },
  { img: "/images/biz-barber.webp", title: "Barbershops", line: "Fade + beard · 30 min · ₹399" },
  { img: "/images/biz-tutor.webp", title: "Tutors & coaching", line: "Maths · 60 min · ₹800" },
  { img: "/images/biz-repair.webp", title: "Repair shops", line: "Screen fix · ₹2,499" },
  { img: "/images/biz-consultant.webp", title: "Studios & consultants", line: "Strategy call · ₹1,500" },
];

function Shops() {
  return (
    <section className="mx-auto max-w-6xl px-5 pb-28">
      <SectionHead eyebrow="Who it's for" title={<>If you book it by the hour, <span className="text-neon">we've got you</span></>} />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        {SHOPS.map((s, i) => (
          <motion.div key={s.title} {...reveal} transition={{ ...reveal.transition, delay: i * 0.07 }}
            className={cn("group relative overflow-hidden rounded-3xl border border-white/[0.08]", i === 0 ? "col-span-2 row-span-2 min-h-[420px] md:col-span-2" : "min-h-[200px]")}>
            <img src={s.img} alt={s.title} loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-[1.2s] ease-out group-hover:scale-110" />
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(7_7_12/.1),rgb(7_7_12/.92))]" />
            <div className="absolute inset-0 bg-[linear-gradient(135deg,rgb(139_92_246/.35),transparent_55%,rgb(34_211_238/.25))] opacity-0 mix-blend-screen transition duration-500 group-hover:opacity-100" />
            <div className="absolute inset-x-0 bottom-0 p-4">
              <h3 className={cn("font-semibold text-white", i === 0 ? "text-2xl" : "text-base")}>{s.title}</h3>
              <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/40 px-2.5 py-1 text-xs text-white/75 backdrop-blur">
                <CalendarCheck2 className="size-3.5 text-violet-300" /> {s.line}
              </p>
            </div>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ How it works
function HowItWorks() {
  const steps = [
    { icon: Store, title: "Set up your business", text: "Add services, prices, staff and opening hours. About two minutes." },
    { icon: Globe2, title: "Share your booking link", text: "Post it on WhatsApp or Instagram. Customers book themselves, 24/7." },
    { icon: Zap, title: "Let it run itself", text: "Confirmations, reminders, invoices and payment follow-ups go out automatically." },
  ];
  return (
    <section id="how" className="relative scroll-mt-24 overflow-hidden border-y border-white/[0.06] bg-white/[0.015] py-28">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHead eyebrow="How it works" title={<>Up and running <span className="text-neon">before lunch</span></>} />
        <div className="relative grid gap-6 md:grid-cols-3">
          <div className="absolute top-12 right-[16%] left-[16%] hidden h-px overflow-hidden bg-white/10 md:block">
            <div className="absolute inset-y-0 w-1/4 bg-[linear-gradient(90deg,transparent,#e879f9,transparent)] [animation:lb-beam_3s_linear_infinite]" />
          </div>
          {steps.map((s, i) => (
            <motion.div key={s.title} {...reveal} transition={{ ...reveal.transition, delay: i * 0.12 }} className="relative text-center">
              <div className="relative mx-auto grid size-24 place-items-center rounded-3xl border border-white/10 bg-[#0d0d16]">
                <div className="absolute inset-0 rounded-3xl bg-[radial-gradient(circle,rgb(139_92_246/.35),transparent_70%)]" />
                <s.icon className="relative size-9 text-violet-200" />
                <span className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full bg-[linear-gradient(135deg,#8b5cf6,#d946ef)] text-xs font-bold text-white">{i + 1}</span>
              </div>
              <h3 className="mt-6 text-xl font-semibold text-white">{s.title}</h3>
              <p className="mx-auto mt-2 max-w-xs text-white/55">{s.text}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ Automation
const WORKFLOWS = [
  { icon: Mail, name: "Booking confirmation", when: "The moment someone books", fn: "send-appointment-confirmation" },
  { icon: Timer, name: "24h & 1h reminders", when: "Checked every 15 minutes", fn: "send-appointment-reminder" },
  { icon: Receipt, name: "Invoice + PDF", when: "When a visit is completed", fn: "generate-and-send-invoice" },
  { icon: Clock, name: "Overdue follow-ups", when: "Daily, in your local time", fn: "send-overdue-payment-reminder" },
  { icon: BarChart3, name: "Daily business report", when: "At the time you choose", fn: "send-daily-business-report" },
  { icon: ServerCog, name: "Error alerts", when: "If anything ever fails", fn: "handle-automation-errors" },
];

function Automation() {
  return (
    <section id="automation" className="mx-auto max-w-6xl scroll-mt-24 px-5 py-28">
      <SectionHead eyebrow="Native cloud automation, no n8n or Zapier" title={<>Six workflows, <span className="text-neon">zero busywork</span></>}
        text="Database triggers and Supabase Cron hand work to Edge Functions, which send real email through Resend. Every run is logged and retried safely." />
      <motion.div {...reveal} className="glass mx-auto mb-10 flex max-w-3xl flex-wrap items-center justify-center gap-2 rounded-2xl p-3 text-xs font-medium text-white/70 sm:gap-3 sm:text-sm">
        {[["Booking saved", Database], ["pg_net / Cron", Clock], ["Edge Function", CloudCog], ["Resend email", Mail], ["Delivered ✓", CheckCircle2]].map(([t, I], k, arr) => {
          const Icon = I as typeof Mail;
          return (
            <span key={t as string} className="flex items-center gap-2 sm:gap-3">
              <span className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5"><Icon className="size-3.5 text-cyan-300" />{t as string}</span>
              {k < arr.length - 1 && <ArrowRight className="size-3.5 text-fuchsia-300/70" />}
            </span>
          );
        })}
      </motion.div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {WORKFLOWS.map((w, i) => (
          <motion.div key={w.fn} {...reveal} transition={{ ...reveal.transition, delay: i * 0.05 }} {...spotlightHandlers()}
            className="spotlight rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5 transition hover:border-fuchsia-400/30">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-[linear-gradient(135deg,rgb(139_92_246/.3),rgb(34_211_238/.15))] text-white"><w.icon className="size-5" /></span>
              <div><h3 className="font-semibold text-white">{w.name}</h3><p className="text-sm text-white/50">{w.when}</p></div>
            </div>
            <code className="mt-4 block truncate rounded-lg border border-white/[0.06] bg-black/30 px-3 py-1.5 font-mono text-xs text-cyan-200">{w.fn}</code>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ Cloud (course)
const CLOUD = [
  { icon: CloudCog, t: "SaaS", d: "One multi-tenant app for every business" },
  { icon: Database, t: "PaaS", d: "Supabase Postgres, Auth, Storage, Functions" },
  { icon: Network, t: "Infrastructure", d: "Cloudflare edge CDN + serverless Deno" },
  { icon: KeyRound, t: "Security", d: "OAuth, JWT, RLS, Vault, signed webhooks" },
  { icon: Globe2, t: "Web APIs", d: "REST, RPC, Resend API, webhooks" },
  { icon: HardDrive, t: "Cloud storage", d: "Private PDFs via signed links" },
  { icon: Users, t: "Collaboration", d: "Owners and staff on live data" },
  { icon: Lock, t: "Standards", d: "TLS, OAuth 2.0 + PKCE, JWT, JSON" },
];

function Cloud() {
  return (
    <section className="mx-auto max-w-6xl px-5 pb-28">
      <SectionHead eyebrow="Cloud Computing · Unit III: Access to Cloud" title={<>Built on the <span className="text-neon">cloud stack</span></>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {CLOUD.map((c, i) => (
          <motion.div key={c.t} {...reveal} transition={{ ...reveal.transition, delay: i * 0.04 }}
            className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 transition hover:-translate-y-0.5 hover:border-cyan-400/30">
            <c.icon className="size-5 text-cyan-300" />
            <h3 className="mt-3 font-semibold text-white">{c.t}</h3>
            <p className="mt-1 text-sm text-white/50">{c.d}</p>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ Pricing
function Pricing() {
  const { data } = useQuery(async () => {
    const { data, error } = await supabase.from("plan_limits").select("*").order("price_minor");
    if (error) throw error;
    return data as { plan: string; display_name: string; max_staff: number; max_services: number; max_appointments_per_month: number; price_minor: number; features: Record<string, boolean> }[];
  }, []);
  return (
    <section id="pricing" className="mx-auto max-w-6xl scroll-mt-24 px-5 pb-28">
      <SectionHead eyebrow="Pricing" title={<>Simple plans that <span className="text-neon">grow with you</span></>} text="Start free. Upgrade when your calendar fills up." />
      <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-2">
        {(data ?? []).map((p, i) => {
          const pro = p.plan === "pro";
          return (
            <motion.div key={p.plan} {...reveal} transition={{ ...reveal.transition, delay: i * 0.1 }}
              className={cn("relative rounded-3xl p-8", pro ? "neon-border bg-[radial-gradient(120%_80%_at_50%_0%,rgb(139_92_246/.22),#0d0d16_60%)] glow-violet" : "border border-white/[0.08] bg-white/[0.02]")}>
              {pro && <span className="absolute -top-3 right-8 rounded-full bg-[linear-gradient(90deg,#8b5cf6,#d946ef)] px-3 py-1 text-xs font-semibold text-white">Most popular</span>}
              <h3 className="text-lg font-semibold text-white">{p.display_name}</h3>
              <div className="mt-4 flex items-end gap-1">
                <span className="text-5xl font-semibold text-white">{p.price_minor ? money(p.price_minor, "INR").replace(/\.00$/, "") : "₹0"}</span>
                <span className="mb-2 text-sm text-white/45">/ month</span>
              </div>
              <ul className="mt-7 space-y-3 text-sm text-white/70">
                {[`Up to ${p.max_staff} team members`, `Up to ${p.max_services} services`, `${p.max_appointments_per_month.toLocaleString("en-IN")} appointments / month`,
                  "Booking page, confirmations & reminders", "PDF invoices & payment tracking",
                  p.features.overdue_followups ? "Automatic overdue follow-ups" : null, p.features.daily_report ? "Daily business report email" : null]
                  .filter(Boolean).map((f) => <li key={f} className="flex gap-2.5"><CheckCircle2 className={cn("mt-0.5 size-4 shrink-0", pro ? "text-fuchsia-300" : "text-emerald-400")} />{f}</li>)}
              </ul>
              <Button asChild className="mt-8 w-full" size="lg" variant={pro ? "glow" : "outline"}>
                <Link to="/login?next=/onboarding">{pro ? "Start 14-day Pro trial" : "Start free"}</Link>
              </Button>
            </motion.div>
          );
        })}
      </div>
      {(data ?? []).length > 0 && <p className="mt-6 text-center text-xs text-white/40">Pro starts as a free trial. Card payments switch on once a payment gateway is connected.</p>}
    </section>
  );
}

// ------------------------------------------------------------------ FAQ
const FAQS = [
  ["Do my customers need an account?", "They sign in with Google in one tap when they book, so they can manage or cancel their booking later and receive email updates."],
  ["Will customers really get emails?", "Yes. Confirmations, reminders and invoices are sent through Resend, a real email provider, and every delivery is tracked in your dashboard."],
  ["Can two customers book the same time?", "No. The database itself blocks overlapping bookings, even if two people click at the exact same moment."],
  ["Can my staff see my earnings?", "Only if you allow it. You choose per person whether they can see billing or record payments."],
  ["What does it cost?", "The Free plan covers a small shop with 2 team members and 5 services. Pro unlocks larger teams, overdue follow-ups and daily reports."],
];

function Faq() {
  return (
    <section id="faq" className="mx-auto max-w-3xl scroll-mt-24 px-5 pb-28">
      <SectionHead eyebrow="Questions" title={<>Good to <span className="text-neon">know</span></>} />
      <div className="space-y-3">
        {FAQS.map(([q, a], i) => (
          <motion.details key={q} {...reveal} transition={{ ...reveal.transition, delay: i * 0.05 }}
            className="group rounded-2xl border border-white/[0.07] bg-white/[0.02] px-5 open:border-violet-400/30 open:bg-white/[0.035]">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium text-white [&::-webkit-details-marker]:hidden">
              {q}<ChevronDown className="size-5 shrink-0 text-white/40 transition group-open:rotate-180 group-open:text-violet-300" />
            </summary>
            <p className="pb-5 text-white/60">{a}</p>
          </motion.details>
        ))}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ CTA + footer
function FinalCta() {
  const { session } = useAuth();
  return (
    <section className="px-5 pb-20">
      <motion.div {...reveal} className="neon-border relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] px-6 py-20 text-center md:py-24">
        <img src="/images/hero-towers.webp" alt="" loading="lazy" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-35" />
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(70%_80%_at_50%_100%,rgb(139_92_246/.45),rgb(7_7_12/.92)_70%)]" />
        <h2 className="mx-auto max-w-3xl text-4xl font-semibold text-white md:text-6xl">Open for bookings, <span className="text-neon">24/7.</span></h2>
        <p className="mx-auto mt-5 max-w-xl text-lg text-white/65">Set up your business in two minutes and share your booking link today.</p>
        <Button asChild size="lg" variant="glow" className="mt-9">
          <Link to={session ? "/app" : "/login?next=/onboarding"}>{session ? "Go to dashboard" : "Create your business free"} <ArrowRight /></Link>
        </Button>
      </motion.div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-white/[0.06] py-10 text-sm text-white/45">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 md:flex-row">
        <Logo />
        <p className="text-center">Supabase · Cloudflare Pages · Resend · React. A Cloud Computing course project. Photos: <a className="hover:text-white" href="https://unsplash.com/license" target="_blank" rel="noreferrer">Unsplash</a></p>
        <p>© {new Date().getFullYear()} LocalBiz Cloud</p>
      </div>
    </footer>
  );
}

export default function Landing() {
  return (
    <div className="min-h-screen overflow-x-clip bg-background text-white">
      <Nav />
      <Hero />
      <Marquee />
      <Features />
      <Shops />
      <HowItWorks />
      <Automation />
      <Cloud />
      <Pricing />
      <Faq />
      <FinalCta />
      <Footer />
    </div>
  );
}
