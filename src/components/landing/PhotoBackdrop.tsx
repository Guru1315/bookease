import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

export interface Slide { src: string; caption: string; position?: string }

// Real photos (Unsplash License), self-hosted as optimised WebP in /public/images
export const CITY_SLIDES: Slide[] = [
  { src: "/images/hero-towers.webp", caption: "Glass towers · after dark", position: "center 40%" },
  { src: "/images/hero-waterfront.webp", caption: "Waterfront skyline · city lights", position: "center 55%" },
  { src: "/images/hero-mountain.webp", caption: "Downtown at blue hour", position: "center 60%" },
  { src: "/images/hero-starry.webp", caption: "Skyline under the stars", position: "center 60%" },
];

function seeded(n: number) {
  let s = n;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

/** Floating out-of-focus city lights rising slowly over the photo. */
function Bokeh({ count = 28 }: { count?: number }) {
  const dots = useMemo(() => {
    const r = seeded(42);
    return Array.from({ length: count }, () => ({
      left: r() * 100, size: 6 + r() * 26, dur: 14 + r() * 22, delay: -r() * 30, drift: (r() - 0.5) * 80,
      hue: r() > 0.55 ? "253,224,138" : r() > 0.3 ? "165,243,252" : "244,114,182", o: 0.25 + r() * 0.45,
    }));
  }, [count]);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {dots.map((d, i) => (
        <span key={i} className="lb-bokeh absolute bottom-[-40px] rounded-full"
          style={{
            left: `${d.left}%`, width: d.size, height: d.size, animationDuration: `${d.dur}s`, animationDelay: `${d.delay}s`,
            background: `radial-gradient(circle, rgba(${d.hue},${d.o}) 0%, rgba(${d.hue},0) 70%)`,
            ["--drift" as string]: `${d.drift}px`,
          } as React.CSSProperties} />
      ))}
    </div>
  );
}

/**
 * Full-bleed photo slideshow: crossfade + Ken Burns (alternating zoom/pan), pointer parallax,
 * aurora glow, light sweep, bokeh and readability gradients.
 */
export function PhotoBackdrop({ slides = CITY_SLIDES, interval = 7000, className, indicators = false, dim = 0.55, start = 0 }: {
  slides?: Slide[]; interval?: number; className?: string; indicators?: boolean; dim?: number; start?: number;
}) {
  const [i, setI] = useState(start % slides.length);
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    if (reduced || slides.length < 2) return;
    const t = setInterval(() => setI((v) => (v + 1) % slides.length), interval);
    return () => clearInterval(t);
  }, [slides.length, interval, reduced]);

  // preload the rest so crossfades never flash
  useEffect(() => { slides.forEach((s) => { const img = new Image(); img.src = s.src; }); }, [slides]);

  const mx = useMotionValue(0), my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 30, damping: 20 }), sy = useSpring(my, { stiffness: 30, damping: 20 });
  const px = useTransform(sx, (v) => v * -18), py = useTransform(sy, (v) => v * -12);
  const gx = useTransform(sx, (v) => v * 40);
  useEffect(() => {
    const onMove = (e: PointerEvent) => { mx.set(e.clientX / window.innerWidth - 0.5); my.set(e.clientY / window.innerHeight - 0.5); };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [mx, my]);

  const zoomIn = i % 2 === 0;
  const slide = slides[i];

  return (
    <div className={cn("pointer-events-none absolute inset-0 overflow-hidden bg-[#050816]", className)} aria-hidden={!indicators}>
      <motion.div className="absolute -inset-8" style={{ x: px, y: py }}>
        <AnimatePresence initial={false}>
          <motion.img
            key={slide.src}
            src={slide.src}
            alt=""
            draggable={false}
            className="absolute inset-0 h-full w-full object-cover will-change-transform"
            style={{ objectPosition: slide.position ?? "center" }}
            initial={{ opacity: 0, scale: zoomIn ? 1.04 : 1.18, x: zoomIn ? -20 : 20 }}
            animate={{ opacity: 1, scale: zoomIn ? 1.18 : 1.04, x: zoomIn ? 20 : -20 }}
            exit={{ opacity: 0 }}
            transition={{ opacity: { duration: 1.8, ease: "easeInOut" }, scale: { duration: (interval + 2500) / 1000, ease: "linear" }, x: { duration: (interval + 2500) / 1000, ease: "linear" } }}
          />
        </AnimatePresence>
      </motion.div>

      {/* colour grading + aurora */}
      <div className="absolute inset-0 bg-gradient-to-br from-indigo-950/50 via-transparent to-fuchsia-950/30 mix-blend-multiply" />
      <motion.div style={{ x: gx }} className="absolute inset-0 mix-blend-screen">
        <div className="lb-glow absolute -top-40 -left-20 h-[520px] w-[620px] rounded-full bg-indigo-500/25 blur-[130px]" />
        <div className="lb-glow absolute -top-32 right-0 h-[460px] w-[520px] rounded-full bg-cyan-400/15 blur-[130px]" style={{ animationDelay: "2s" }} />
      </motion.div>
      <Bokeh />
      {/* light sweep across the glass */}
      <div className="absolute inset-0 overflow-hidden mix-blend-overlay">
        <div className="lb-glass-sweep absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/30 to-transparent" />
      </div>
      {/* readability: top + bottom fades and vignette */}
      <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, rgba(5,8,22,${dim}) 0%, rgba(5,8,22,${dim * 0.35}) 40%, rgba(5,8,22,${dim * 0.55}) 75%, rgba(5,8,22,0.95) 100%)` }} />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_40%,rgba(2,4,14,.65)_100%)]" />

      {indicators && (
        <div className="pointer-events-auto absolute right-5 bottom-28 z-20 hidden items-end gap-4 md:flex">
          <AnimatePresence mode="wait">
            <motion.p key={slide.caption} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
              className="mr-2 text-xs font-medium tracking-wide text-white/70">{slide.caption}</motion.p>
          </AnimatePresence>
          {slides.map((s, k) => (
            <button key={s.src} onClick={() => setI(k)} aria-label={`Show photo ${k + 1}`}
              className="relative h-1 w-10 cursor-pointer overflow-hidden rounded-full bg-white/25">
              {k === i && <motion.span key={`${i}-bar`} className="absolute inset-y-0 left-0 bg-white" initial={{ width: "0%" }} animate={{ width: "100%" }} transition={{ duration: interval / 1000, ease: "linear" }} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
