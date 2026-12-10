"use client";

import { useEffect, useState } from "react";
import { Button, cx } from "@/components/ui/primitives";
import { countdown, meetupLabel } from "@/lib/client/format";

/**
 * Opening the vault can't be undone (nobody can un-see a Reel), so it takes three
 * deliberate taps: the button, then two "are you sure" steps. The second step
 * says plainly if this is earlier than the scheduled watch night.
 * Steps reset after 15 seconds of no answer, and the confirm button moves
 * between steps so a double-tap can't skip through.
 */
export function ConfirmOpen({
  meetupAt,
  disabled,
  busy,
  label,
  onConfirm,
  size = "lg",
  className,
}: {
  meetupAt: string | null;
  disabled?: boolean;
  busy?: boolean;
  label: string;
  onConfirm: () => void;
  size?: "md" | "lg";
  className?: string;
}) {
  const [step, setStep] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    if (step === 0) return;
    const t = setTimeout(() => setStep(0), 15_000);
    return () => clearTimeout(t);
  }, [step]);

  const early = meetupAt ? !countdown(meetupAt).past : false;
  const c = meetupAt ? countdown(meetupAt) : null;
  const when =
    c && early
      ? c.days >= 1
        ? `${c.days} day${c.days === 1 ? "" : "s"} early`
        : c.hours >= 1
          ? `${c.hours} hour${c.hours === 1 ? "" : "s"} early`
          : `${Math.max(1, c.minutes)} minute${c.minutes === 1 ? "" : "s"} early`
      : null;

  if (step === 0) {
    return (
      <Button tone="primary" size={size} className={className} disabled={disabled} busy={busy} onClick={() => setStep(1)}>
        {label}
      </Button>
    );
  }

  if (step === 1) {
    return (
      <div className={cx("flex flex-col gap-3 border-y border-line py-4", className)}>
        <p className="text-ink">Open the vault?</p>
        <p className="text-sm text-muted">Everyone&apos;s Reels start playing on the TV. Once something&apos;s been seen, it&apos;s been seen.</p>
        <div className="flex gap-2">
          <Button tone="primary" onClick={() => setStep(2)}>Yes, keep going</Button>
          <Button tone="ghost" onClick={() => setStep(0)}>Cancel</Button>
        </div>
      </div>
    );
  }

  return (
    <div className={cx("flex flex-col gap-3 border-y border-accent/60 py-4", className)}>
      <p className="text-ink">Last check.</p>
      <p className="text-sm text-muted">
        {when && meetupAt ? (
          <>
            Watch night is scheduled for <span className="text-ink">{meetupLabel(meetupAt)}</span>. This opens it <span className="text-accent">{when}</span>, and the countdown stops.
          </>
        ) : (
          "This is it. The vault opens for real."
        )}
      </p>
      {/* Cancel sits where "Yes" was on the last step, so a double-tap cancels instead of confirming. */}
      <div className="flex gap-2">
        <Button tone="ghost" onClick={() => setStep(0)}>Cancel</Button>
        <Button tone="danger" busy={busy} onClick={() => { setStep(0); onConfirm(); }}>
          Open it now
        </Button>
      </div>
    </div>
  );
}
