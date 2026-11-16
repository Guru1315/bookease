import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { memo, useEffect, useMemo } from "react";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
 * Procedural, animated night-time skyline of modern glass towers.
 * Three parallax layers drift horizontally (seamless loop) and react to the pointer.
 * Deterministic (seeded) so server/client renders match and it never "jumps".
 * ------------------------------------------------------------------------- */

const W = 1440; // tile width (each layer renders two tiles side by side for a seamless loop)
const H = 560;

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Win { x: number; y: number; w: number; h: number; color: string; o: number; flicker?: { dur: number; delay: number } }
interface Building { x: number; w: number; h: number; path: string; windows: Win[]; glass: boolean; beacon?: { x: number; y: number }; stripes: number[] }

interface LayerSpec { seed: number; minH: number; maxH: number; minW: number; maxW: number; lit: number; winW: number; winH: number; maxWindows: number }

function generate(spec: LayerSpec): Building[] {
  const rnd = mulberry32(spec.seed);
  const out: Building[] = [];
  let x = -10;
  while (x < W) {
    const w = Math.round(spec.minW + rnd() * (spec.maxW - spec.minW));
    const h = Math.round(spec.minH + rnd() * (spec.maxH - spec.minH));
    const top = H - h;
    const kind = rnd();
    let path: string;
    let roof = top;
    let beacon: Building["beacon"];
    if (kind < 0.22) {
      // stepped setback tower
      const s = Math.round(w * 0.18);
      const st = Math.round(18 + rnd() * 30);
      path = `M${x},${H} L${x},${top + st} L${x + s},${top + st} L${x + s},${top} L${x + w - s},${top} L${x + w - s},${top + st} L${x + w},${top + st} L${x + w},${H} Z`;
      if (rnd() > 0.4) beacon = { x: x + w / 2, y: top - 4 };
    } else if (kind < 0.4) {
      // slanted crown (modern glass)
      const dir = rnd() > 0.5;
      const drop = Math.round(20 + rnd() * 40);
      path = dir
        ? `M${x},${H} L${x},${top + drop} L${x + w},${top} L${x + w},${H} Z`
        : `M${x},${H} L${x},${top} L${x + w},${top + drop} L${x + w},${H} Z`;
      roof = top + drop / 2;
    } else if (kind < 0.55 && h > spec.maxH * 0.7) {
      // spire / antenna skyscraper
      const sp = Math.round(30 + rnd() * 50);
      path = `M${x},${H} L${x},${top} L${x + w / 2 - 2},${top} L${x + w / 2},${top - sp} L${x + w / 2 + 2},${top} L${x + w},${top} L${x + w},${H} Z`;
      beacon = { x: x + w / 2, y: top - sp };
    } else if (kind < 0.68) {
      // rounded top
      const r = Math.min(w / 2, 26);
      path = `M${x},${H} L${x},${top + r} Q${x},${top} ${x + r},${top} L${x + w - r},${top} Q${x + w},${top} ${x + w},${top + r} L${x + w},${H} Z`;
    } else {
      path = `M${x},${H} L${x},${top} L${x + w},${top} L${x + w},${H} Z`;
      if (rnd() > 0.75) beacon = { x: x + w - 6, y: top - 3 };
    }

    // windows grid
    const windows: Win[] = [];
    const padX = Math.max(4, Math.round(w * 0.12));
    const gapX = spec.winW + Math.round(2 + rnd() * 4);
    const gapY = spec.winH + Math.round(4 + rnd() * 5);
    const cols = Math.max(1, Math.floor((w - padX * 2 + (gapX - spec.winW)) / gapX));
    const startX = x + (w - (cols * gapX - (gapX - spec.winW))) / 2;
    const warm = rnd() > 0.45;
    const startY = roof + 14;
    for (let yy = startY; yy < H - 18 && windows.length < spec.maxWindows; yy += gapY) {
      for (let c = 0; c < cols && windows.length < spec.maxWindows; c++) {
        if (rnd() > spec.lit) continue;
        const tint = rnd();
        const color = warm ? (tint > 0.85 ? "#ffffff" : tint > 0.35 ? "#fde68a" : "#fcd34d")
                           : (tint > 0.85 ? "#ffffff" : tint > 0.4 ? "#a5f3fc" : "#c7d2fe");
        const o = 0.45 + rnd() * 0.55;
        windows.push({
          x: startX + c * gapX, y: yy, w: spec.winW, h: spec.winH, color, o,
          flicker: rnd() < 0.09 ? { dur: 3 + rnd() * 7, delay: rnd() * 8 } : undefined,
        });
      }
    }
    const glass = rnd() > 0.55;
    const stripes = glass ? Array.from({ length: Math.floor(w / 14) }, (_, i) => x + 7 + i * 14) : [];
    out.push({ x, w, h, path, windows, glass, beacon, stripes });
    x += w + Math.round(rnd() * 10) - 2;
  }
  return out;
}

const LAYERS = [
  { id: "far", spec: { seed: 7, minH: 150, maxH: 330, minW: 40, maxW: 90, lit: 0.12, winW: 2, winH: 3, maxWindows: 40 },
    body: ["#2a2766", "#1f1d55"], opacity: 0.55, speed: 260, parallax: 8 },
  { id: "mid", spec: { seed: 21, minH: 180, maxH: 420, minW: 50, maxW: 120, lit: 0.3, winW: 3, winH: 4, maxWindows: 70 },
    body: ["#1a1847", "#121034"], opacity: 0.9, speed: 170, parallax: 16 },
  { id: "near", spec: { seed: 99, minH: 160, maxH: 470, minW: 70, maxW: 160, lit: 0.26, winW: 4, winH: 6, maxWindows: 90 },
    body: ["#0e0d2b", "#08081c"], opacity: 1, speed: 115, parallax: 28 },
] as const;

const LayerSvg = memo(function LayerSvg({ id, buildings, body, glassy }: { id: string; buildings: Building[]; body: readonly [string, string]; glassy: boolean }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" className="h-full w-1/2 shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id={`b-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={body[0]} />
          <stop offset="1" stopColor={body[1]} />
        </linearGradient>
        <linearGradient id={`g-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#818cf8" stopOpacity=".22" />
          <stop offset=".5" stopColor="#22d3ee" stopOpacity=".06" />
          <stop offset="1" stopColor="#c084fc" stopOpacity=".16" />
        </linearGradient>
      </defs>
      {buildings.map((b, i) => (
        <g key={i}>
          <path d={b.path} fill={`url(#b-${id})`} />
          {glassy && b.glass && <path d={b.path} fill={`url(#g-${id})`} />}
          {glassy && b.stripes.map((sx, k) => (
            <line key={k} x1={sx} x2={sx} y1={H - b.h + 10} y2={H} stroke="#a5b4fc" strokeOpacity=".07" strokeWidth="1" />
          ))}
          {b.windows.map((w, k) => (
            <rect
              key={k} x={w.x} y={w.y} width={w.w} height={w.h} rx={0.6} fill={w.color} opacity={w.o}
              className={w.flicker ? "lb-window" : undefined}
              style={w.flicker ? ({ animationDuration: `${w.flicker.dur}s`, animationDelay: `${w.flicker.delay}s`, ["--o" as string]: w.o } as React.CSSProperties) : undefined}
            />
          ))}
          {b.beacon && (
            <>
              <circle cx={b.beacon.x} cy={b.beacon.y} r={6} fill="#f43f5e" opacity=".25" className="lb-beacon" style={{ animationDelay: `${(i % 5) * 0.4}s` }} />
              <circle cx={b.beacon.x} cy={b.beacon.y} r={1.8} fill="#fb7185" className="lb-beacon" style={{ animationDelay: `${(i % 5) * 0.4}s` }} />
            </>
          )}
        </g>
      ))}
    </svg>
  );
});

function Stars() {
  const stars = useMemo(() => {
    const r = mulberry32(3);
    return Array.from({ length: 90 }, () => ({
      left: r() * 100, top: r() * 55, size: r() * 1.8 + 0.6, dur: 2 + r() * 5, delay: r() * 6,
    }));
  }, []);
  return (
    <div className="absolute inset-0" aria-hidden="true">
      {stars.map((s, i) => (
        <span key={i} className="lb-twinkle absolute rounded-full bg-white"
          style={{ left: `${s.left}%`, top: `${s.top}%`, width: s.size, height: s.size, animationDuration: `${s.dur}s`, animationDelay: `${s.delay}s` }} />
      ))}
    </div>
  );
}

function Traffic() {
  const cars = useMemo(() => {
    const r = mulberry32(11);
    return Array.from({ length: 9 }, (_, i) => ({ rev: i % 2 === 1, dur: 7 + r() * 9, delay: -r() * 14, len: 26 + r() * 30 }));
  }, []);
  return (
    <div className="absolute inset-x-0 bottom-0 h-10 overflow-hidden" aria-hidden="true">
      <div className="absolute inset-0 bg-gradient-to-b from-[#07071a] to-[#03030c]" />
      <div className="absolute inset-x-0 top-1/2 h-px bg-[repeating-linear-gradient(90deg,rgba(255,255,255,.18)_0_18px,transparent_18px_40px)]" />
      {cars.map((c, i) => (
        <span key={i}
          className={cn("absolute h-[3px] rounded-full", c.rev ? "lb-car-rev top-[68%] bg-gradient-to-l from-rose-500 via-rose-400/70 to-transparent" : "lb-car top-[28%] bg-gradient-to-r from-transparent via-amber-100/70 to-white")}
          style={{ width: c.len, animationDuration: `${c.dur}s`, animationDelay: `${c.delay}s`, boxShadow: c.rev ? "0 0 10px 2px rgba(244,63,94,.55)" : "0 0 12px 2px rgba(254,243,199,.6)" }} />
      ))}
    </div>
  );
}

export function Skyline({ className, intensity = "full" }: { className?: string; intensity?: "full" | "soft" }) {
  const layers = useMemo(() => LAYERS.map((l) => ({ ...l, buildings: generate(l.spec) })), []);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 40, damping: 18 });
  const sy = useSpring(my, { stiffness: 40, damping: 18 });

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      mx.set((e.clientX / window.innerWidth - 0.5) * 2);
      my.set((e.clientY / window.innerHeight - 0.5) * 2);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [mx, my]);

  const x0 = useTransform(sx, (v) => v * -LAYERS[0].parallax);
  const x1 = useTransform(sx, (v) => v * -LAYERS[1].parallax);
  const x2 = useTransform(sx, (v) => v * -LAYERS[2].parallax);
  const y2 = useTransform(sy, (v) => v * -6);
  const xs = [x0, x1, x2];
  const auroraX = useTransform(sx, (v) => v * 30);

  return (
    <div className={cn("pointer-events-none absolute inset-0 overflow-hidden bg-[#050816]", className)} aria-hidden="true">
      {/* Sky */}
      <div className="absolute inset-0 bg-[radial-gradient(120%_80%_at_50%_100%,#3b2f8f_0%,#1e1b4b_35%,#0b1026_65%,#050816_100%)]" />
      <motion.div style={{ x: auroraX }} className="absolute inset-0">
        <div className="lb-glow absolute -top-40 left-[8%] h-[520px] w-[520px] rounded-full bg-indigo-600/30 blur-[120px]" />
        <div className="lb-glow absolute -top-24 right-[6%] h-[460px] w-[460px] rounded-full bg-cyan-500/20 blur-[120px]" style={{ animationDelay: "1.5s" }} />
        <div className="lb-glow absolute top-[28%] left-[40%] h-[380px] w-[620px] rounded-full bg-fuchsia-600/15 blur-[140px]" style={{ animationDelay: "3s" }} />
      </motion.div>
      <Stars />
      {/* Moon */}
      <div className="lb-float absolute top-[12%] right-[14%] size-16 rounded-full bg-gradient-to-br from-white to-indigo-100 shadow-[0_0_80px_30px_rgba(199,210,254,.25)] md:size-20" />

      {/* Skyline layers */}
      <div className={cn("absolute inset-x-0 bottom-0", intensity === "full" ? "h-[60%]" : "h-[55%]")}>
        {layers.map((l, i) => (
          <motion.div key={l.id} style={{ x: xs[i], y: i === 2 ? y2 : undefined, opacity: l.opacity }} className="absolute -inset-x-10 bottom-0 h-full">
            <div className="lb-drift flex h-full w-[200%]" style={{ animationDuration: `${l.speed}s` }}>
              <LayerSvg id={`${l.id}a`} buildings={l.buildings} body={l.body} glassy={i > 0} />
              <LayerSvg id={`${l.id}b`} buildings={l.buildings} body={l.body} glassy={i > 0} />
            </div>
          </motion.div>
        ))}
        {/* Light sweep across the glass */}
        <div className="absolute inset-0 overflow-hidden mix-blend-overlay">
          <div className="lb-glass-sweep absolute inset-y-0 w-1/4 bg-gradient-to-r from-transparent via-white/25 to-transparent" />
        </div>
        {/* Haze at street level */}
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-indigo-950/80 via-indigo-900/20 to-transparent" />
        <Traffic />
      </div>
    </div>
  );
}
