"use client";

// New Year's Eve header decoration (see src/lib/seasonal.ts for when it shows):
// a canvas fireworks show filling the blue header, plus a static party hat,
// "2027" glasses and party blower on the logo. Purely decorative - hidden from
// assistive tech, never captures clicks, clipped to the header, and the show
// does not run for people who asked for reduced motion.

import { useEffect, useRef } from "react";

// One solid colour per firework - rocket, trail, burst and fading sparks all
// share it.
const COLORS = [
  "#ff2d3d", // red
  "#ff4fa3", // pink
  "#a855f7", // purple
  "#2f6bff", // electric blue
  "#22e05a", // green
  "#ffe600", // yellow
  "#ff8a00", // orange
  "#19e3d0", // turquoise
  "#ffc83a", // gold
  "#e6ebf2", // silver
];

type Rocket = { x: number; y: number; targetY: number; vy: number; trail: { x: number; y: number }[] };
type Spark = { x: number; y: number; vx: number; vy: number; life: number; decay: number; size: number };
type Show = { color: string; rocket: Rocket | null; sparks: Spark[] };

// Exponential drag rate (1/s) on the sparks: they open out fast, then drift.
const DRAG = 2.2;

const rand = (min: number, max: number) => min + Math.random() * (max - min);

export function NewYearFireworks() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const fireworks: Show[] = [];
    let colorIdx = Math.floor(Math.random() * COLORS.length);
    let nextLaunch = 0; // ms timestamp of the next launch
    let rafId = 0;
    let last = 0;
    let visible = true;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
    });
    io.observe(canvas);

    // Launch one firework: random position, height and size, next colour.
    const launch = () => {
      colorIdx = (colorIdx + 1 + Math.floor(Math.random() * 3)) % COLORS.length;
      const x = rand(width * 0.04, width * 0.96);
      fireworks.push({
        color: COLORS[colorIdx],
        sparks: [],
        rocket: { x, y: height + 4, targetY: rand(height * 0.28, height * 0.55), vy: -rand(height * 0.5, height * 0.65), trail: [] },
      });
    };

    const explode = (fw: Show, x: number, y: number) => {
      // Big, soft bursts: reach is the distance the sparks travel before drag
      // stops them (speed / drag rate), so it scales with the header height.
      const radius = rand(height * 0.75, height * 1.15);
      const count = width < 520 ? 60 : 90;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + rand(-0.08, 0.08);
        const speed = radius * DRAG * rand(0.55, 1);
        fw.sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 1,
          decay: rand(0.3, 0.42), // 2.5-3.5s of slow fading
          size: rand(1.3, 2.1),
        });
      }
    };

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const dt = Math.min((now - (last || now)) / 1000, 0.05);
      last = now;
      if (!visible) return;

      // Fireworks go off one at a time: a new rocket only once no rocket is
      // still in flight (earlier bursts may still be fading out).
      const inFlight = fireworks.some((f) => f.rocket);
      if (!inFlight && now >= nextLaunch) {
        launch();
        nextLaunch = now + rand(900, 1700);
      }

      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";

      for (let i = fireworks.length - 1; i >= 0; i--) {
        const fw = fireworks[i];
        ctx.fillStyle = fw.color;
        ctx.strokeStyle = fw.color;
        ctx.shadowColor = fw.color;

        const r = fw.rocket;
        if (r) {
          r.trail.push({ x: r.x, y: r.y });
          if (r.trail.length > 26) r.trail.shift();
          r.y += r.vy * dt;
          r.x += Math.sin(r.y * 0.15) * 0.15;
          // Glowing trail: older points are smaller and fainter.
          ctx.shadowBlur = 8;
          ctx.lineCap = "round";
          for (let t = 1; t < r.trail.length; t++) {
            const k = t / r.trail.length;
            ctx.globalAlpha = k * 0.7;
            ctx.lineWidth = 0.8 + k * 1.8;
            ctx.beginPath();
            ctx.moveTo(r.trail[t - 1].x, r.trail[t - 1].y);
            ctx.lineTo(r.trail[t].x, r.trail[t].y);
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.moveTo(r.trail[r.trail.length - 1].x, r.trail[r.trail.length - 1].y);
          ctx.lineTo(r.x, r.y);
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.beginPath();
          ctx.arc(r.x, r.y, 2.4, 0, Math.PI * 2);
          ctx.fill();
          if (r.y <= r.targetY) {
            explode(fw, r.x, r.y);
            fw.rocket = null;
          }
        }

        ctx.shadowBlur = 6;
        for (let s = fw.sparks.length - 1; s >= 0; s--) {
          const p = fw.sparks[s];
          const drag = Math.exp(-DRAG * dt);
          p.vx *= drag;
          p.vy = p.vy * drag + 22 * dt; // drag plus a gentle fall
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.life -= p.decay * dt;
          if (p.life <= 0) {
            fw.sparks.splice(s, 1);
            continue;
          }
          ctx.globalAlpha = p.life * p.life;
          ctx.lineWidth = p.size * (0.5 + p.life * 0.5);
          ctx.beginPath();
          ctx.moveTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;

        if (!fw.rocket && fw.sparks.length === 0) fireworks.splice(i, 1);
      }
      ctx.shadowBlur = 0;
      ctx.globalCompositeOperation = "source-over";
    };
    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />;
}

// Worn on the logo - all static, drawn in the logo's own 100x100 coordinate
// space (the overlay covers the logo box exactly, so it scales with the logo)
// and extending past the box where needed. Navy outlines keep the colourful
// accessories readable against the white logo lines.
const OUTLINE = "#19365c";

export function PartyHat() {
  // Upright gold-and-silver cone sitting on the top of the logo circle.
  return (
    <svg aria-hidden viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      <g strokeLinejoin="round" strokeLinecap="round">
        <path d="M18 16 L50 -52 L82 16 Z" fill="#ffc83a" />
        <path d="M43 -36 L57 -36 L62 -25 L38 -25 Z" fill="#e6ebf2" />
        <path d="M32 -9 L68 -9 L73 1 L27 1 Z" fill="#e6ebf2" />
        <path d="M22 6 L78 6 L82 16 L18 16 Z" fill="#e6ebf2" />
        <path d="M18 16 L50 -52 L82 16 Z" fill="none" stroke={OUTLINE} strokeWidth="2.5" />
        <path d="M16 16 L84 16" stroke={OUTLINE} strokeWidth="3.5" />
        <circle cx="50" cy="-54" r="8" fill="#ffd95a" stroke={OUTLINE} strokeWidth="2.5" />
      </g>
    </svg>
  );
}

// Oversized glasses: the lenses ARE the digits 2-0-2-7, stroked thick with a
// bridge between the middle two and temples at the sides.
export function Glasses2027() {
  const digit = (d: string, x: number, color: string) => {
    const common = { fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const;
    const path =
      d === "2" ? "M1 6 C1 -2 15 -2 15 6 C15 12 1 16 1 24 L15 24" : d === "7" ? "M1 1 L15 1 L6 24" : null;
    return (
      <g transform={`translate(${x} 0)`}>
        {path ? (
          <>
            <path d={path} stroke={OUTLINE} strokeWidth="9" {...common} />
            <path d={path} stroke={color} strokeWidth="5.5" {...common} />
          </>
        ) : (
          <>
            <ellipse cx="8" cy="12.5" rx="7" ry="11.5" stroke={OUTLINE} strokeWidth="9" fill="rgba(255,255,255,0.35)" />
            <ellipse cx="8" cy="12.5" rx="7" ry="11.5" stroke={color} strokeWidth="5.5" fill="none" />
          </>
        )}
      </g>
    );
  };
  return (
    <svg aria-hidden viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      <g transform="translate(8.5 30) scale(0.85)">
        <path d="M-2 8 L-8 4 M108 8 L114 4" stroke={OUTLINE} strokeWidth="3" strokeLinecap="round" />
        <path d="M44 12 L56 12" stroke={OUTLINE} strokeWidth="6" strokeLinecap="round" />
        <path d="M44 12 L56 12" stroke="#ffc83a" strokeWidth="3" strokeLinecap="round" />
        {digit("2", 0, "#ffc83a")}
        {digit("0", 24, "#e6ebf2")}
        {digit("2", 58, "#ffc83a")}
        {digit("7", 82, "#e6ebf2")}
      </g>
    </svg>
  );
}

// Party horn held in the mouth, pointing out to the side: a gold cone that
// flares to a wide bell, with silver bands. Static - it is never "blown".
export function PartyBlower() {
  return (
    <svg aria-hidden viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      <g strokeLinejoin="round" strokeLinecap="round">
        <path d="M50 62 L106 44 L112 80 Z" fill="#ffc83a" stroke={OUTLINE} strokeWidth="3" />
        <path d="M70 56 L76 74 L84 71 L80 53 Z" fill="#e6ebf2" />
        <path d="M92 50 L97 79 L104 77 L99 47 Z" fill="#e6ebf2" />
        <path d="M106 44 L112 80" stroke={OUTLINE} strokeWidth="3.5" />
        <path d="M50 62 L106 44 L112 80 Z" fill="none" stroke={OUTLINE} strokeWidth="3" />
        <circle cx="50" cy="62" r="3.5" fill="#e6ebf2" stroke={OUTLINE} strokeWidth="2" />
      </g>
    </svg>
  );
}
