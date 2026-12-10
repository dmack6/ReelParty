"use client";

import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export { cx };

type Tone = "primary" | "secondary" | "ghost" | "danger";

const TONE: Record<Tone, string> = {
  primary: "bg-accent text-accent-ink border-accent hover:brightness-110 disabled:brightness-75",
  secondary: "bg-raised text-ink border-line hover:border-line-strong",
  ghost: "bg-transparent text-muted border-transparent hover:text-ink",
  danger: "bg-transparent text-danger border-danger/40 hover:border-danger",
};

/** Button styling for things that must be links (<a>), so we never nest a button in an anchor. */
export function buttonClass(tone: Tone = "secondary", size: "md" | "lg" = "md", extra?: string) {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-md border font-medium transition-[filter,border-color,color,opacity] duration-150",
    size === "lg" ? "h-13 px-5 text-base" : "h-10 px-4 text-sm",
    TONE[tone],
    extra,
  );
}

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; size?: "md" | "lg"; busy?: boolean }
>(function Button({ tone = "secondary", size = "md", busy, className, children, disabled, ...rest }, ref) {
  return (
    <button
      ref={ref}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={buttonClass(tone, size, cx("disabled:cursor-not-allowed disabled:opacity-60", className))}
      {...rest}
    >
      {busy ? <span className="font-mono text-xs tracking-widest">···</span> : children}
    </button>
  );
});

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      className={cx(
        "h-11 w-full rounded-md border border-line bg-raised px-3 text-ink placeholder:text-faint transition-colors duration-150 hover:border-line-strong focus:border-accent focus:outline-none",
        className,
      )}
      {...rest}
    />
  );
});

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm text-muted">
        {label}
      </label>
      {children}
      {hint ? <p className="text-xs text-faint">{hint}</p> : null}
    </div>
  );
}

/** Toggleable 1-tap chip. Active = amber hairline + ink text, never a filled pill. */
export function Chip({ active, onClick, children, disabled }: { active?: boolean; onClick?: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cx(
        "h-9 rounded-sm border px-3 text-sm transition-colors duration-150",
        active ? "border-accent text-ink" : "border-line text-muted hover:border-line-strong hover:text-ink",
        disabled && "opacity-50",
      )}
    >
      {children}
    </button>
  );
}

export function Avatar({ emoji, color, size = 32 }: { emoji: string; color: string; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-grid shrink-0 place-items-center rounded-full"
      style={{ width: size, height: size, background: `${color}26`, boxShadow: `inset 0 0 0 1px ${color}`, fontSize: size * 0.52 }}
    >
      {emoji}
    </span>
  );
}

/** Small uppercase mono label used as a section header. */
export function Eyebrow({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between border-b border-line pb-2">
      <h2 className="font-mono text-xs uppercase tracking-[0.14em] text-muted">{children}</h2>
      {right}
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 border-b border-line py-3">
      <span>
        <span className="block text-ink">{label}</span>
        {hint ? <span className="mt-0.5 block text-sm text-muted">{hint}</span> : null}
      </span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden
        className="relative mt-1 h-6 w-10 shrink-0 rounded-full border border-line bg-raised transition-colors duration-150 peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-accent"
      >
        <span
          className={cx(
            "absolute top-0.5 size-4.5 rounded-full transition-[left,background] duration-150",
            checked ? "left-[18px] bg-accent-ink" : "left-0.5 bg-muted",
          )}
        />
      </span>
    </label>
  );
}
