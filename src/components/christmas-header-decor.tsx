// Seasonal header decoration (see src/lib/seasonal.ts for when it shows):
// a dense, slow snowfall filling the whole top bar, and a large Santa hat
// that takes the place of the logo icon. Purely decorative - hidden from
// assistive tech, never captures clicks, clipped to the bar, and the falling
// is switched off for people who asked for reduced motion (globals.css).

const WHITE = "#ffffff";
const CREAM = "#f6ecd6";

// Fixed sizes/positions/timings (no randomness) so the server render is
// stable. Flakes are spread over the full width of the bar; the negative
// delays start every flake part-way through its fall, so the snow looks full
// from the first paint instead of building up from the top.
const FLAKE_COUNT = 64;
const FLAKES = Array.from({ length: FLAKE_COUNT }, (_, i) => {
  const size = 5 + ((i * 7) % 10); // 5-14px
  const duration = 11 + ((i * 11) % 14); // 11-24s, slower for no particular size
  return {
    left: (i * 37 + 5) % 100,
    size,
    duration,
    delay: -((i * 53) % 100) / 100 * duration,
    opacity: (0.35 + ((i * 13) % 6) * 0.11).toFixed(2), // 0.35-0.90
    restTop: 5 + ((i * 29) % 85),
    color: i % 3 === 0 ? CREAM : WHITE,
    dot: size < 8,
  };
});

export function ChristmasSnow() {
  return (
    <div aria-hidden className="xmas-snow pointer-events-none absolute inset-0 overflow-hidden">
      {/* One flake shape, reused by every <use>: three crossing lines with a
          small V feather near each tip - thin, even strokes. */}
      <svg width="0" height="0" className="absolute">
        <symbol id="xmas-flake-shape" viewBox="-10 -10 20 20">
          <g fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
            <g id="xmas-flake-arm">
              <path d="M0 -9V9" />
              <path d="M-2.4 -7.2L0 -4.8L2.4 -7.2" />
              <path d="M-2.4 7.2L0 4.8L2.4 7.2" />
            </g>
            <use href="#xmas-flake-arm" transform="rotate(60)" />
            <use href="#xmas-flake-arm" transform="rotate(120)" />
          </g>
        </symbol>
      </svg>
      {FLAKES.map((f, i) => (
        <svg
          key={i}
          width={f.size}
          height={f.size}
          viewBox="0 0 20 20"
          className="xmas-flake"
          style={
            {
              left: `${f.left}%`,
              color: f.color,
              animationDuration: `${f.duration}s`,
              animationDelay: `${f.delay.toFixed(2)}s`,
              "--o": f.opacity,
              "--rest-top": `${f.restTop}%`,
            } as React.CSSProperties
          }
        >
          {f.dot ? <circle cx="10" cy="10" r="8" fill="currentColor" /> : <use href="#xmas-flake-shape" />}
        </svg>
      ))}
    </div>
  );
}

// Worn on the logo: both drawn in the logo's own coordinate space (the
// overlay covers the logo box exactly, so they scale with the logo on every
// screen) and extending past the box - the hat above it, the beard below.
// The logo circle has radius ~46 around (50,50). Navy outlines keep the white
// beard and cream brim readable against the white logo lines.
const OUTLINE = "#19365c";

export function SantaHat() {
  return (
    <svg aria-hidden viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      <g transform="rotate(-10 50 10)">
        <path d="M12 10 C10 -22 36 -46 68 -40 C86 -36 92 -14 88 10 Z" fill="#c8202f" />
        <path d="M12 10 C10 -22 36 -46 68 -40 C54 -26 44 -8 42 10 Z" fill="#a31d2d" opacity="0.55" />
        <rect x="4" y="2" width="92" height="17" rx="8.5" fill={CREAM} stroke={OUTLINE} strokeWidth="1.5" />
        <circle cx="71" cy="-40" r="11" fill={CREAM} stroke={OUTLINE} strokeWidth="1.5" />
      </g>
    </svg>
  );
}

export function SantaBeard() {
  return (
    <svg aria-hidden viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      <g fill="#ffffff" stroke={OUTLINE} strokeWidth="1.5" strokeLinejoin="round">
        <path d="M8 58 C20 70 34 62 50 68 C66 62 80 70 92 58 C94 82 74 108 50 112 C26 108 6 82 8 58 Z" />
        <circle cx="30" cy="98" r="8" />
        <circle cx="50" cy="106" r="9" />
        <circle cx="70" cy="98" r="8" />
      </g>
    </svg>
  );
}
