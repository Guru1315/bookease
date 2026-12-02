import { AnimatePresence, motion } from "framer-motion";
import { BellRing, CalendarCheck2, CheckCircle2, FileText, Mail, Receipt, Search, Sparkles, TrendingUp } from "lucide-react";
import { useEffect, useState } from "react";

/* A living, animated mock of the dashboard used in the landing hero. Pure UI, no data calls. */

const SCHEDULE = [
  { t: "9:30", name: "Asha R.", svc: "Hair spa", tone: "from-violet-500/30 to-violet-500/5 border-violet-400/40" },
  { t: "10:15", name: "Rahul K.", svc: "Fade + beard", tone: "from-cyan-500/25 to-cyan-500/5 border-cyan-400/40" },
  { t: "11:00", name: "Meera S.", svc: "Maths tutoring", tone: "from-fuchsia-500/25 to-fuchsia-500/5 border-fuchsia-400/40" },
  { t: "12:30", name: "Dev P.", svc: "Screen repair", tone: "from-emerald-500/25 to-emerald-500/5 border-emerald-400/40" },
];

const FEED = [
  { icon: CalendarCheck2, color: "text-violet-300 bg-violet-500/15", title: "New booking", sub: "Asha R. · Hair spa · 9:30 AM" },
  { icon: Mail, color: "text-cyan-300 bg-cyan-500/15", title: "Confirmation delivered", sub: "via Resend · 0.6s" },
  { icon: Receipt, color: "text-emerald-300 bg-emerald-500/15", title: "Invoice paid", sub: "INV-2026-00042 · ₹1,250 · UPI" },
  { icon: BellRing, color: "text-amber-300 bg-amber-500/15", title: "Reminder sent", sub: "1 hour before · Rahul K." },
  { icon: FileText, color: "text-fuchsia-300 bg-fuchsia-500/15", title: "PDF invoice generated", sub: "Stored privately · signed link" },
];

export function ProductPreview() {
  const [shown, setShown] = useState(1);
  const [feed, setFeed] = useState(0);
  useEffect(() => {
    const a = setInterval(() => setShown((n) => (n >= SCHEDULE.length ? 1 : n + 1)), 1800);
    const b = setInterval(() => setFeed((n) => (n + 1) % FEED.length), 2200);
    return () => { clearInterval(a); clearInterval(b); };
  }, []);
  const visibleFeed = [0, 1, 2].map((k) => FEED[(feed + k) % FEED.length]);

  return (
    <div className="overflow-hidden rounded-[22px] border border-white/10 bg-[#0b0b13]/90 shadow-[0_40px_120px_-30px_rgb(124_58_237/.55),inset_0_1px_0_rgb(255_255_255/.06)] backdrop-blur-xl">
      {/* window chrome */}
      <div className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-3">
        <span className="size-2.5 rounded-full bg-[#ff5f57]" /><span className="size-2.5 rounded-full bg-[#febc2e]" /><span className="size-2.5 rounded-full bg-[#28c840]" />
        <div className="mx-auto flex w-full max-w-xs items-center gap-2 rounded-lg bg-white/[0.04] px-3 py-1 text-[11px] text-white/40">
          <Search className="size-3" /> localbiz-cloud.pages.dev/app
        </div>
      </div>
      <div className="grid grid-cols-12 gap-3 p-3 sm:p-4">
        {/* stats */}
        <div className="col-span-12 grid grid-cols-3 gap-3">
          {[["Today", "12", "bookings"], ["Collected", "₹18,400", "this week"], ["No-shows", "−63%", "with reminders"]].map(([k, v, s], i) => (
            <motion.div key={k} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 + i * 0.12 }}
              className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-3">
              <p className="text-[10px] tracking-wide text-white/40 uppercase">{k}</p>
              <p className="mt-1 text-lg font-semibold text-white sm:text-xl">{v}</p>
              <p className="text-[10px] text-white/35">{s}</p>
            </motion.div>
          ))}
        </div>
        {/* schedule */}
        <div className="col-span-12 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 sm:col-span-7">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-medium text-white/80">Today's schedule</p>
            <span className="flex items-center gap-1.5 text-[10px] text-emerald-300"><span className="lb-pulse-dot size-1.5 rounded-full bg-emerald-400" /> live</span>
          </div>
          <div className="space-y-2">
            {SCHEDULE.map((a, i) => (
              <AnimatePresence key={a.t}>
                {i < shown && (
                  <motion.div layout initial={{ opacity: 0, x: -16, scale: 0.97 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0 }}
                    transition={{ type: "spring", stiffness: 260, damping: 22 }}
                    className={`flex items-center gap-3 rounded-lg border bg-gradient-to-r px-3 py-2 ${a.tone}`}>
                    <span className="w-10 text-[11px] font-semibold text-white/90">{a.t}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-white">{a.name}</p>
                      <p className="truncate text-[10px] text-white/50">{a.svc}</p>
                    </div>
                    <CheckCircle2 className="size-3.5 text-emerald-300" />
                  </motion.div>
                )}
              </AnimatePresence>
            ))}
          </div>
        </div>
        {/* revenue + feed */}
        <div className="col-span-12 flex flex-col gap-3 sm:col-span-5">
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-white/80"><TrendingUp className="size-3.5 text-cyan-300" /> Revenue</p>
            <svg viewBox="0 0 200 64" className="mt-2 h-16 w-full" aria-hidden="true">
              <defs>
                <linearGradient id="pvl" x1="0" x2="1"><stop offset="0" stopColor="#8b5cf6" /><stop offset=".6" stopColor="#e879f9" /><stop offset="1" stopColor="#22d3ee" /></linearGradient>
                <linearGradient id="pvf" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#a78bfa" stopOpacity=".35" /><stop offset="1" stopColor="#a78bfa" stopOpacity="0" /></linearGradient>
              </defs>
              <motion.path d="M0 52 C 20 48, 30 40, 50 42 S 80 30, 100 32 S 130 18, 150 22 S 180 8, 200 6 L 200 64 L 0 64 Z" fill="url(#pvf)"
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.4, duration: 1 }} />
              <motion.path d="M0 52 C 20 48, 30 40, 50 42 S 80 30, 100 32 S 130 18, 150 22 S 180 8, 200 6" fill="none" stroke="url(#pvl)" strokeWidth="2.5" strokeLinecap="round"
                initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.8, duration: 1.6, ease: "easeInOut" }} />
            </svg>
          </div>
          <div className="flex-1 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-white/80"><Sparkles className="size-3.5 text-fuchsia-300" /> Automations</p>
            <div className="relative space-y-1.5">
              <AnimatePresence initial={false} mode="popLayout">
                {visibleFeed.map((f) => (
                  <motion.div key={f.title} layout initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 14 }}
                    transition={{ type: "spring", stiffness: 300, damping: 26 }}
                    className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-2 py-1.5">
                    <span className={`grid size-6 shrink-0 place-items-center rounded-md ${f.color}`}><f.icon className="size-3.5" /></span>
                    <div className="min-w-0">
                      <p className="truncate text-[11px] font-medium text-white">{f.title}</p>
                      <p className="truncate text-[10px] text-white/45">{f.sub}</p>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
