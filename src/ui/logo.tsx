import { useId } from "react";

/** Two gently curved seams running rim to rim, like a real ball. */
const seams = "M0.6 6.2C4.6 8.6 7.6 14.4 8.4 24.4M23.4 17.8C19.4 15.4 16.4 9.6 15.6 -0.4";

/** The logo's seams scaled to a radius-9 ball, for the line-drawn version. */
const lineSeams = "M3.45 7.65C6.45 9.45 8.7 13.8 9.3 21.3M20.55 16.35C17.55 14.55 15.3 10.2 14.7 2.7";

/** The logo ball as a line drawing in currentColor, for icons. */
export function BallLines({ className = "", strokeWidth = 2 }: { className?: string; strokeWidth?: number }) {
  const clip = `${useId()}-ball`;
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" className={className} aria-hidden>
      <clipPath id={clip}>
        <circle cx="12" cy="12" r="9" />
      </clipPath>
      <circle cx="12" cy="12" r="9" />
      <path d={lineSeams} clipPath={`url(#${clip})`} />
    </svg>
  );
}

/**
 * "PAD" in line white, "EL" in ball yellow, and the "O" drawn as a padel ball (white seams with a soft
 * green edge, so they show at small sizes too). Sized by font-size.
 */
function Wordmark() {
  return (
    <span className="inline-flex items-baseline font-display leading-none font-extrabold uppercase">
      <span className="text-chalk">Pad</span>
      <span className="ml-[0.06em] text-ball">El</span>
      {/* Sits on the baseline and is 0.8em tall, the display font's cap height, so it lines up with the L. */}
      {/* The element itself is round, which clips the seams to the rim. */}
      <svg viewBox="0 0 24 24" aria-hidden="true" className="ml-[0.03em] h-[0.8em] w-[0.8em] rounded-full bg-ball">
        <path d={seams} fill="none" stroke="#9cc21a" strokeWidth="3.4" strokeLinecap="round" />
        <path d={seams} fill="none" stroke="#ffffff" strokeWidth="1.9" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/** The padELO logo on a patch of court blue with a court-line border. The same in light and dark. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex rounded-[0.18em] bg-court px-[0.22em] pt-[0.16em] pb-[0.14em] shadow-[inset_0_0_0_0.04em_var(--color-chalk)] ${className}`}
      aria-label="padELO"
      role="img"
    >
      <Wordmark />
    </span>
  );
}

/**
 * The logo painted on a padel court seen from above: blue surface and lines, glass walls at the ends
 * and the first metres of the sides, mesh fence in between, the net, and four floodlights. For big
 * spots like the club screen; use Logo where it's small.
 */
export function CourtLogo({ className = "" }: { className?: string }) {
  // 200 × 100 is the 20 × 10 m court; the wall band is 3 units deep.
  const id = useId();
  return (
    <div className={`relative aspect-[2/1] w-full overflow-hidden rounded-2xl ${className}`} aria-label="padELO" role="img">
      <svg viewBox="0 0 200 100" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <pattern id={`${id}-mesh`} width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <path d="M0 0H2.4M0 0V2.4" stroke="#c9d3dc" strokeWidth="0.35" />
          </pattern>
          <radialGradient id={`${id}-flood`}>
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
        </defs>
        {/* Fence frame and surface. */}
        <rect width="200" height="100" fill="#111315" />
        <rect x="3" y="3" width="194" height="94" fill="var(--color-court)" />
        {/* Lines: service lines 6.95 m from the net, the centre service line, faint so the name reads. */}
        <g stroke="#f7f9fb" strokeOpacity="0.45" strokeWidth="0.8" fill="none">
          <path d="M30.5 3V97M169.5 3V97M30.5 50H169.5" />
        </g>
        {/* Net across the middle. */}
        <rect x="99.2" y="3" width="1.6" height="94" fill="#111315" opacity="0.55" />
        <rect x="99.6" y="3" width="0.8" height="94" fill="#f7f9fb" opacity="0.8" />
        {/* Mesh fence along the sides between the glass. */}
        <rect x="40" y="0" width="120" height="3" fill={`url(#${id}-mesh)`} />
        <rect x="40" y="97" width="120" height="3" fill={`url(#${id}-mesh)`} />
        {/* Glass: both ends and the first 4 m of each side. */}
        <g fill="#cfe8ff" fillOpacity="0.55" stroke="#f7f9fb" strokeOpacity="0.9" strokeWidth="0.4">
          <rect x="0.2" y="0.2" width="2.8" height="99.6" />
          <rect x="197" y="0.2" width="2.8" height="99.6" />
          <rect x="3" y="0.2" width="37" height="2.8" />
          <rect x="160" y="0.2" width="37" height="2.8" />
          <rect x="3" y="97" width="37" height="2.8" />
          <rect x="160" y="97" width="37" height="2.8" />
        </g>
        {/* Floodlights in the four corners, just inside the rounding, throwing light onto the court.
            Only in dark mode: the light theme sets --floodlights to 0. */}
        <g style={{ opacity: "var(--floodlights, 1)" }}>
          {[
            [5, 5],
            [195, 5],
            [5, 95],
            [195, 95],
          ].map(([x, y]) => (
            <g key={`${x}-${y}`}>
              <ellipse cx={x} cy={y} rx="34" ry="28" fill={`url(#${id}-flood)`} />
              <circle cx={x} cy={y} r="2" fill="#ffffff" />
            </g>
          ))}
        </g>
      </svg>
      <div className="absolute inset-0 grid place-items-center text-[clamp(2.5rem,16vw,4.5rem)]">
        <Wordmark />
      </div>
    </div>
  );
}
