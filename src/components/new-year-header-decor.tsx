"use client";

// New Year's Eve header decoration (see src/lib/seasonal.ts for when it shows):
// a slow, fine-particle fireworks display over the blue header, plus a small,
// static set of champagne-gold accessories on the logo (party hat, 2027
// glasses, foil party blower). Purely decorative - hidden from assistive tech,
// never captures clicks, clipped to the header, and the display does not run
// for people who asked for reduced motion.

import { useEffect, useRef } from "react";

// One colour per firework: rocket, trail, burst and dissolving sparks all
// share it. Soft, jewel-like tones - nothing neon.
const COLORS = [
  "#ecd29a", // champagne gold
  "#dfe5ec", // platinum silver
  "#e8a99c", // rose gold
  "#3fb98a", // emerald
  "#5b8def", // sapphire
  "#c24a66", // burgundy
  "#a891e6", // soft violet
];

const ZONES = 6; // the bar is cut into zones so bursts cover its whole width
const DRAG = 0.95; // 1/s: sparks open out gradually, then drift
const GRAVITY = 13; // px/s^2, gentle
const MAX_ACTIVE = 2; // fireworks in the air at once (rocket climbing or burst still bright)
const ACTIVE_BURST_MS = 3200; // a burst counts as "active" for this long after it opens

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  decay: number;
  drag: number;
  size: number;
  streak: boolean; // burst spark with a short fine tail vs. trail dust
  phase: number;
  freq: number;
};
type Rocket = { x: number; y: number; startY: number; targetY: number; speed: number; seed: number };
type Show = { color: string; rocket: Rocket | null; sparks: Spark[]; burstAt: number };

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
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
    let colorQueue: string[] = [];
    let zoneQueue: number[] = [];
    let lastColor = "";
    let nextLaunch = 0;
    let rafId = 0;
    let last = 0;
    let visible = true;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
    });
    io.observe(canvas);

    const shuffled = <T,>(items: T[]): T[] => {
      const a = [...items];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };

    const launch = () => {
      // Colours and horizontal zones each go through a shuffled pass, so the
      // palette alternates and the whole width of the bar gets its turn.
      if (colorQueue.length === 0) {
        colorQueue = shuffled(COLORS);
        if (colorQueue[colorQueue.length - 1] === lastColor) colorQueue.reverse();
      }
      const color = colorQueue.pop() as string;
      lastColor = color;
      if (zoneQueue.length === 0) zoneQueue = shuffled(Array.from({ length: ZONES }, (_, i) => i));
      const zone = zoneQueue.pop() as number;
      fireworks.push({
        color,
        sparks: [],
        burstAt: 0,
        rocket: {
          x: (zone + rand(0.15, 0.85)) * (width / ZONES),
          y: height + 4,
          startY: height + 4,
          targetY: rand(height * 0.3, height * 0.5),
          speed: height * rand(0.5, 0.6),
          seed: rand(0, 6.28),
        },
      });
    };

    // A rounded chrysanthemum: hundreds of fine sparks thrown in every direction
    // of a sphere (seen from the side), so the burst is dense and ball-like.
    // Each spark has its own drag, so the burst opens out unevenly and softly.
    const explode = (fw: Show, x: number, y: number, now: number) => {
      const reach = rand(height * 0.85, height * 1.2);
      const count = width < 520 ? 190 : 320;
      for (let i = 0; i < count; i++) {
        const angle = rand(0, Math.PI * 2);
        const z = rand(-1, 1);
        const shell = i % 4 !== 0; // most sparks on the outer shell, some inside
        const radial = Math.sqrt(1 - z * z) * (shell ? rand(0.9, 1) : rand(0.3, 0.85));
        const drag = DRAG * rand(0.85, 1.2);
        const speed = reach * drag * radial;
        fw.sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 1,
          decay: rand(0.17, 0.25), // roughly 4 - 6 s to dissolve
          drag,
          size: rand(0.9, 1.4),
          streak: true,
          phase: rand(0, 6.28),
          freq: rand(5, 14),
        });
      }
      fw.burstAt = now;
    };

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const dt = Math.min((now - (last || now)) / 1000, 0.05);
      last = now;
      if (!visible) return;

      // Up to two fireworks at once, but never launched together: a new rocket
      // leaves after a pause, so each one starts a little after the other.
      const active = fireworks.filter((f) => f.rocket || (f.burstAt > 0 && now - f.burstAt < ACTIVE_BURST_MS)).length;
      if (active < MAX_ACTIVE && now >= nextLaunch) {
        launch();
        nextLaunch = now + rand(1300, 2100);
      }

      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      const t = now / 1000;

      for (let i = fireworks.length - 1; i >= 0; i--) {
        const fw = fireworks[i];
        ctx.fillStyle = fw.color;
        ctx.strokeStyle = fw.color;

        const r = fw.rocket;
        if (r) {
          // Slow climb that eases off near the top; leaves a fine trail of
          // tiny sparkling dust behind it.
          const left = Math.max((r.y - r.targetY) / (r.startY - r.targetY), 0);
          r.y -= r.speed * (0.3 + 0.7 * left) * dt;
          r.x += Math.sin(t * 3 + r.seed) * 4 * dt;
          for (let k = 0; k < 2; k++) {
            fw.sparks.push({
              x: r.x + rand(-0.6, 0.6),
              y: r.y + rand(0, 2),
              vx: rand(-5, 5),
              vy: rand(4, 16),
              life: 1,
              decay: rand(1.1, 1.8),
              drag: 1.5,
              size: rand(0.5, 0.9),
              streak: false,
              phase: rand(0, 6.28),
              freq: rand(14, 28),
            });
          }
          ctx.globalAlpha = 0.95;
          ctx.beginPath();
          ctx.arc(r.x, r.y, 1.1, 0, Math.PI * 2);
          ctx.fill();
          if (r.y <= r.targetY) {
            explode(fw, r.x, r.y, now);
            fw.rocket = null;
          }
        }

        for (let s = fw.sparks.length - 1; s >= 0; s--) {
          const p = fw.sparks[s];
          const drag = Math.exp(-p.drag * dt);
          p.vx *= drag;
          p.vy = p.vy * drag + GRAVITY * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.life -= p.decay * dt;
          if (p.life <= 0) {
            fw.sparks.splice(s, 1);
            continue;
          }
          // Fine twinkle: brightness shimmers, and fades out smoothly.
          const twinkle = 0.65 + 0.35 * Math.sin(t * p.freq + p.phase);
          ctx.globalAlpha = Math.pow(p.life, 1.1) * twinkle;
          if (p.streak) {
            ctx.lineWidth = p.size;
            ctx.beginPath();
            ctx.moveTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * 0.6, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;

        if (!fw.rocket && fw.sparks.length === 0) fireworks.splice(i, 1);
      }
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
// and kept small: hairline metallic strokes in champagne gold, with soft
// gradients for the reflections, so the original logo stays the focus.

// Shared champagne-gold gradient stops (each svg declares its own copy under
// its own id, since ids are document-wide).
function GoldStops() {
  return (
    <>
      <stop offset="0" stopColor="#f8ecc9" />
      <stop offset="0.35" stopColor="#d8b673" />
      <stop offset="0.65" stopColor="#a98543" />
      <stop offset="1" stopColor="#f1dca8" />
    </>
  );
}

// A midnight-navy cone with bold champagne-gold trim, sitting on the top
// right of the logo circle at a slight angle (tangent to the circle).
export function PartyHat() {
  return (
    <svg aria-hidden viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      <defs>
        <linearGradient id="ny-hat-gold" x1="0" y1="0" x2="1" y2="1">
          <GoldStops />
        </linearGradient>
        <linearGradient id="ny-hat-body" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#24437a" />
          <stop offset="0.5" stopColor="#10264b" />
          <stop offset="1" stopColor="#081330" />
        </linearGradient>
        <radialGradient id="ny-hat-pom" cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fff6dc" />
          <stop offset="0.5" stopColor="#dbb86e" />
          <stop offset="1" stopColor="#8f6e33" />
        </radialGradient>
      </defs>
      <g transform="translate(4 -5) rotate(16 72 10)">
        <path d="M53 11 L72 -40 L91 11 Q72 17 53 11 Z" fill="url(#ny-hat-body)" stroke="url(#ny-hat-gold)" strokeWidth="1.3" strokeLinejoin="round" />
        {/* gold band at the base */}
        <path d="M53.8 8.6 Q72 14.6 90.2 8.6 L91 11 Q72 17 53 11 Z" fill="url(#ny-hat-gold)" />
        {/* two fine gold diagonal bands */}
        <path d="M62.6 -14.5 Q72 -11 81.4 -14.5 M58 -2 Q72 2.5 86 -2" stroke="url(#ny-hat-gold)" strokeWidth="1.3" fill="none" strokeLinecap="round" />
        {/* tiny gold stars */}
        <path d="M72 -27 l1 2.4 2.5 .2 -1.9 1.6 .6 2.5 -2.2 -1.4 -2.2 1.4 .6 -2.5 -1.9 -1.6 2.5 -.2 z" fill="url(#ny-hat-gold)" />
        <circle cx="66" cy="3.5" r="0.9" fill="#f4e1ac" />
        <circle cx="78.5" cy="4.5" r="0.9" fill="#f4e1ac" />
        <circle cx="72" cy="-41.5" r="4" fill="url(#ny-hat-pom)" />
      </g>
    </svg>
  );
}

// Champagne-gold round glasses, large enough to be the focal accessory: a
// substantial gold frame, lightly smoked lenses with a hairline reflection, and
// the year standing above them - "20" over the left lens, "27" over the right.
export function Glasses2027() {
  const lens = (cx: number) => (
    <g>
      <circle cx={cx} cy="53" r="18" fill="rgba(8,20,42,0.38)" />
      <path d={`M${cx - 12.5} ${53 - 6} A14 14 0 0 1 ${cx - 4} ${53 - 13.2}`} fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth="1" strokeLinecap="round" />
      <circle cx={cx} cy="53" r="18" fill="none" stroke="url(#ny-glasses-gold)" strokeWidth="2.6" />
    </g>
  );
  const digits = (cx: number, txt: string) => (
    <text
      x={cx}
      y="31.5"
      textAnchor="middle"
      fontFamily="Didot, 'Bodoni MT', 'Playfair Display', Georgia, serif"
      fontWeight="700"
      fontSize="23"
      letterSpacing="0.8"
      fill="url(#ny-glasses-gold)"
      stroke="rgba(6,16,36,0.9)"
      strokeWidth="0.9"
      paintOrder="stroke"
    >
      {txt}
    </text>
  );
  return (
    <svg aria-hidden viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      <defs>
        <linearGradient id="ny-glasses-gold" x1="0" y1="0" x2="1" y2="1">
          <GoldStops />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#ny-glasses-gold)" strokeLinecap="round">
        <path d="M46 50 Q50 45.5 54 50" strokeWidth="2.2" />
        <path d="M11 50 L1 46.5 M89 50 L99 46.5" strokeWidth="1.8" />
      </g>
      {lens(29)}
      {lens(71)}
      {digits(29, "20")}
      {digits(71, "27")}
    </svg>
  );
}

// A small gold-foil party blower held at the mouth: a slim mouthpiece and a
// fine, slightly corrugated foil tube that curves gently out, ending in a tiny
// curl. Static - it is never "blown".
export function PartyBlower() {
  return (
    <svg aria-hidden viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      <defs>
        <linearGradient id="ny-blower-foil" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f8ecc9" />
          <stop offset="0.4" stopColor="#c9a45f" />
          <stop offset="0.7" stopColor="#8f6e33" />
          <stop offset="1" stopColor="#e9d196" />
        </linearGradient>
      </defs>
      <g transform="translate(50 79) scale(1.2) translate(-50 -68)">
        <rect x="48.5" y="66.2" width="8" height="3.4" rx="1.4" fill="url(#ny-blower-foil)" />
        <path d="M56 66.8 C66 66.3 76 63.6 86 61.6 L86.6 66.4 C76 68.4 66 70 56 69.6 Z" fill="url(#ny-blower-foil)" />
        <path d="M57 67.5 C67 67 77 64.6 85 63" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="0.5" strokeLinecap="round" />
        <path d="M62 66.6 L62 69.8 M67.5 66.2 L67.5 69.5 M73 65.4 L73 68.8 M78.5 64.4 L78.5 67.9" stroke="#7a5c28" strokeWidth="0.35" opacity="0.5" fill="none" />
        <path d="M86 61.6 C90.4 60.6 92.6 63.4 90 65.2" fill="none" stroke="url(#ny-blower-foil)" strokeWidth="1" strokeLinecap="round" />
      </g>
    </svg>
  );
}
