/**
 * The padELO wordmark: "PAD" in court blue, "EL" on a ball-yellow chip, and the "O" drawn as a
 * padel ball (a ring with its two seams). Sized by font-size, so `className="text-7xl"` scales it all.
 */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center font-display leading-none font-extrabold uppercase ${className}`} aria-label="padELO" role="img">
      {/* Outlined in court-line white; the stroke is painted behind the fill so the letters keep their shape. */}
      <span className="text-court [paint-order:stroke_fill] [-webkit-text-stroke:0.06em_var(--color-chalk)]">Pad</span>
      {/* Baseline-aligned, so the ball's bottom sits on the baseline; 0.8em is the cap height of the
          display font, so its top meets the top of the L. The ring's outer edge touches the viewBox. */}
      <span className="ml-[0.06em] inline-flex items-baseline rounded-[0.14em] bg-ball px-[0.1em] text-ball-ink">
        El
        <svg viewBox="0 0 24 24" aria-hidden="true" className="ml-[0.03em] h-[0.8em] w-[0.8em]" fill="none" stroke="currentColor">
          <circle cx="12" cy="12" r="10.3" strokeWidth="3.4" />
          <path d="M4.2 7.2c3.4 1.6 5 4.4 5 8.4M19.8 16.8c-3.4-1.6-5-4.4-5-8.4" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      </span>
    </span>
  );
}
