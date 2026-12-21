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
const DRAG = 1.6;
const ZONES = 6;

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
    let zoneQueue: number[] = [];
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
      // Spread over the whole bar: the width is cut into zones that are used
      // in a shuffled order, so every part of the header gets its turn.
      if (zoneQueue.length === 0) {
        zoneQueue = Array.from({ length: ZONES }, (_, i) => i);
        for (let i = zoneQueue.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [zoneQueue[i], zoneQueue[j]] = [zoneQueue[j], zoneQueue[i]];
        }
      }
      const zone = zoneQueue.pop() as number;
      const x = (zone + rand(0.15, 0.85)) * (width / ZONES);
      fireworks.push({
        color: COLORS[colorIdx],
        sparks: [],
        rocket: { x, y: height + 4, targetY: rand(height * 0.28, height * 0.55), vy: -rand(height * 0.32, height * 0.42), trail: [] },
      });
    };

    const explode = (fw: Show, x: number, y: number) => {
      // Big, soft bursts: reach is the distance the sparks travel before drag
      // stops them (speed / drag rate), so it scales with the header height.
      const radius = rand(height * 0.85, height * 1.3);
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
          decay: rand(0.2, 0.28), // 3.5-5s of slow fading
          size: rand(1.3, 2.1),
        });
      }
    };

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const dt = Math.min((now - (last || now)) / 1000, 0.05);
      last = now;
      if (!visible) return;

      // Fireworks go off one after another: a new rocket leaves only after a
      // pause, so at most two are ever in the air and never at the same moment.
      const inFlight = fireworks.filter((f) => f.rocket).length;
      if (inFlight < 2 && now >= nextLaunch) {
        launch();
        nextLaunch = now + rand(1500, 2300);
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
          p.vy = p.vy * drag + 16 * dt; // drag plus a gentle fall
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

// Real glasses with "20" and "27" curved over the top of the two lenses: two round gold frames joined
// by a bridge, with temples at the sides, and the digits in silver on top.
export function Glasses2027() {
  const lens = (cx: number) => (
    <g>
      <circle cx={cx} cy="46" r="18" fill="rgba(255,255,255,0.22)" stroke={OUTLINE} strokeWidth="8" />
      <circle cx={cx} cy="46" r="18" fill="none" stroke="#ffc83a" strokeWidth="4.5" />
    </g>
  );
  return (
    <svg aria-hidden viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      <g strokeLinecap="round">
        <path d="M11 42 L0 38 M89 42 L100 38" stroke={OUTLINE} strokeWidth="5" />
        <path d="M11 42 L0 38 M89 42 L100 38" stroke="#ffc83a" strokeWidth="2.5" />
        <path d="M46 44 Q50 40 54 44" fill="none" stroke={OUTLINE} strokeWidth="6" />
        <path d="M46 44 Q50 40 54 44" fill="none" stroke="#ffc83a" strokeWidth="3" />
      </g>
      {lens(29)}
      {lens(71)}
      <path id="ny-arc-left" d="M4 46 A25 25 0 0 1 54 46" fill="none" />
      <text
        fontFamily="Arial, Helvetica, sans-serif"
        fontWeight="900"
        fontSize="36"
        fill="#f1f4f9"
        stroke={OUTLINE}
        strokeWidth="5.5"
        paintOrder="stroke"
        textAnchor="middle"
      >
        <textPath href="#ny-arc-left" startOffset="50%">
          20
        </textPath>
      </text>
      <path id="ny-arc-right" d="M46 46 A25 25 0 0 1 96 46" fill="none" />
      <text
        fontFamily="Arial, Helvetica, sans-serif"
        fontWeight="900"
        fontSize="36"
        fill="#f1f4f9"
        stroke={OUTLINE}
        strokeWidth="5.5"
        paintOrder="stroke"
        textAnchor="middle"
      >
        <textPath href="#ny-arc-right" startOffset="50%">
          27
        </textPath>
      </text>
    </svg>
  );
}

// Party blower held in the mouth: a straight yellow striped tube that ends in
// a big rolled-up coil. Static - it is never "blown".
export function PartyBlower() {
  const d = "M52 66 L78 66 C94 66 99 52 90 46 C83 41 73 47 77 55 C80 60 87 58 85 53";
  return (
    <svg aria-hidden viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      <g transform="translate(52 72) scale(1.3 -1.3) translate(-52 -66)" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={d} stroke={OUTLINE} strokeWidth="10" />
        <path d={d} stroke="#ffe600" strokeWidth="6.5" />
        <path d={d} stroke="#ffb300" strokeWidth="6.5" strokeDasharray="3 7" />
        <path d="M52 66 L58 66" stroke={OUTLINE} strokeWidth="10" />
        <path d="M52 66 L58 66" stroke="#ffb300" strokeWidth="6.5" />
      </g>
    </svg>
  );
}
