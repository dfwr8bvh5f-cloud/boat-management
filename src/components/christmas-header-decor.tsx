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

// Replaces the logo icon during the season: a red cap with a cream brim and
// pompom, tilted slightly, drawn straight onto the blue bar (no box, no
// border, no background). Sized to fill the logo slot and then some, so it is
// recognisable at a glance on a phone.
export function SantaHat() {
  return (
    <svg
      aria-hidden
      viewBox="2 0 96 90"
      className="pointer-events-none block h-14 w-14 shrink-0 overflow-visible sm:h-16 sm:w-16"
    >
      <g transform="rotate(-10 50 55)">
        <path d="M17 72 C18 38 42 12 72 17 C88 20 91 44 85 72 Z" fill="#c8202f" />
        <path d="M17 72 C18 38 42 12 72 17 C58 26 44 44 40 72 Z" fill="#a31d2d" opacity="0.55" />
        <rect x="9" y="62" width="82" height="22" rx="11" fill={CREAM} />
        <circle cx="75" cy="15" r="11" fill={CREAM} />
      </g>
    </svg>
  );
}
