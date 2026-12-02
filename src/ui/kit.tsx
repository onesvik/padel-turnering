import { type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, useEffect, useRef } from "react";
import { useNavigate } from "react-router";

const paths = {
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  back: "M15 5l-7 7 7 7",
  chevron: "M9 5l7 7-7 7",
  x: "M6 6l12 12M18 6L6 18",
  check: "M5 12.5l4.5 4.5L19 7",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  edit: "M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 100-7 3.5 3.5 0 000 7z",
  users: "M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 000-6M19 15c2 .5 3 2.5 3 6",
  trophy: "M7 4h10v5a5 5 0 01-10 0V4zM7 6H4v1a3 3 0 003 3M17 6h3v1a3 3 0 01-3 3M12 14v4M8 21h8M9 18h6",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  play: "M8 5l11 7-11 7V5z",
  pause: "M8 5v14M16 5v14",
  reset: "M4 12a8 8 0 108-8 8 8 0 00-6 2.7M4 4v4h4",
  shuffle: "M4 7h3c5 0 5 10 10 10h3M4 17h3c2 0 3-1.5 4-3.5M15 9.5C16 8 17 7 19 7h1M18 4l3 3-3 3M18 14l3 3-3 3",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  ball: "M12 21a9 9 0 100-18 9 9 0 000 18zM4.5 7.5c3 1.5 4.5 4 4.5 7.5M19.5 16.5c-3-1.5-4.5-4-4.5-7.5",
  settings:
    "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z",
  flag: "M5 21V4M5 4h11l-2 4 2 4H5",
  sort: "M4 7h16M7 12h10M10 17h4",
  swap: "M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7",
  tv: "M3 5h18v12H3zM8 21h8M12 17v4",
  undo: "M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 010 11H11",
  expand: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  mail: "M4 6h16v12H4zM4 7l8 6 8-6",
  sun: "M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  moon: "M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z",
  help: "M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 114 2c-1 .7-1.5 1.2-1.5 2.5M12 17h.01",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === "more" ? 3.5 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d={paths[name]} />
    </svg>
  );
}

type Variant = "primary" | "ghost" | "danger" | "quiet";

const variants: Record<Variant, string> = {
  primary: "bg-ball text-ball-ink hover:brightness-105 active:brightness-95 shadow-[0_6px_24px_-8px_rgb(215_255_61/0.6)]",
  ghost: "bg-glass text-ink ring-1 ring-line hover:bg-ink/10",
  danger: "bg-loss/15 text-loss ring-1 ring-loss/30 hover:bg-loss/25",
  quiet: "text-mute hover:text-ink",
};

export function Button({
  variant = "ghost",
  icon,
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: IconName }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:pointer-events-none disabled:opacity-40 ${variants[variant]} ${className}`}
      {...rest}
    >
      {icon && <Icon name={icon} className="size-4.5" />}
      {children}
    </button>
  );
}

export function IconButton({
  icon,
  label,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`grid size-10 place-items-center rounded-full text-ink transition hover:bg-ink/10 ${className}`}
      {...rest}
    >
      <Icon name={icon} />
    </button>
  );
}

export function TextInput({ label, className = "", ...rest }: InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  const input = (
    <input
      className={`w-full rounded-xl bg-page/60 px-3.5 py-3 text-base text-ink ring-1 ring-line outline-none placeholder:text-mute/60 focus:ring-2 focus:ring-accent ${className}`}
      {...rest}
    />
  );
  if (!label) return input;
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold tracking-wider text-mute uppercase">{label}</span>
      {input}
    </label>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex rounded-xl bg-page/60 p-1 ring-1 ring-line">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${
            o.value === value ? "bg-ink text-page" : "text-mute hover:text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
  step = 1,
  suffix,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
}) {
  return (
    <div className="inline-flex items-center gap-1 rounded-xl bg-page/60 p-1 ring-1 ring-line">
      <IconButton icon="minus" label="Less" className="size-9" disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))} />
      <span className="min-w-12 text-center font-display text-2xl font-extrabold tabular">
        {value}
        {suffix && <span className="ml-0.5 text-sm font-semibold text-mute">{suffix}</span>}
      </span>
      <IconButton icon="plus" label="More" className="size-9" disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))} />
    </div>
  );
}

/** Bottom sheet on phones, centered dialog on wide screens. */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-3xl bg-surface p-0 text-ink ring-1 ring-line backdrop:bg-fence/50 backdrop:backdrop-blur-sm sm:m-auto sm:max-w-lg sm:rounded-3xl"
    >
      {open && (
        <div className="p-5 pb-safe">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-extrabold tracking-wide uppercase">{title}</h2>
            <IconButton icon="x" label="Close" onClick={onClose} />
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function PageHeader({ title, back, actions, kicker }: { title: ReactNode; back?: boolean; actions?: ReactNode; kicker?: ReactNode }) {
  const navigate = useNavigate();
  return (
    // The bar behind it spans the window, like the tab bar, so on wide screens it doesn't cut a box out of the background.
    <header className="sticky top-0 z-20 -mx-4 mb-4 px-4 pt-safe before:absolute before:inset-y-0 before:left-1/2 before:-z-10 before:w-screen before:-translate-x-1/2 before:border-b before:border-line before:bg-page/80 before:backdrop-blur-md">
      <div className="flex min-h-16 items-center gap-2">
        {back && <IconButton icon="back" label="Back" className="-ml-2" onClick={() => navigate(-1)} />}
        <div className="min-w-0 flex-1">
          {kicker && <div className="truncate text-xs font-semibold tracking-widest text-accent uppercase">{kicker}</div>}
          <h1 className="truncate font-display text-3xl leading-none font-extrabold tracking-wide uppercase">{title}</h1>
        </div>
        {actions}
      </div>
    </header>
  );
}

/** A small text button that opens the phone's own picker (a native select laid invisibly on top). */
export function Picker<T extends string>({
  icon,
  label,
  value,
  options,
  onChange,
}: {
  icon: IconName;
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <label className="relative flex min-w-0 items-center gap-1.5 font-semibold text-ink">
      <Icon name={icon} className="size-4 shrink-0" />
      <span className="truncate">{options.find((o) => o.value === value)?.label}</span>
      <Icon name="chevron" className="size-3.5 shrink-0 rotate-90 text-mute" />
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Section({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-7">
      <div className="mb-2.5 flex items-end justify-between gap-3">
        <h2 className="text-xs font-bold tracking-[0.18em] text-mute uppercase">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Card({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`rounded-2xl bg-surface/80 ring-1 ring-line ${className}`}>{children}</div>;
}

export function Empty({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 grid size-16 place-items-center rounded-full bg-glass text-accent ring-1 ring-line">
        <Icon name={icon} className="size-8" />
      </div>
      <p className="font-display text-2xl font-extrabold uppercase">{title}</p>
      {children && <div className="mt-2 max-w-xs text-sm text-mute">{children}</div>}
    </div>
  );
}

export const pct = (x: number) => `${Math.round(x * 100)}%`;

export const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
