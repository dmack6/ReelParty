"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar, Button, buttonClass, cx, Eyebrow, Toggle } from "@/components/ui/primitives";
import { ModeChips, useWatch, type Command } from "@/components/watch/tv";
import { ConfirmOpen } from "@/components/watch/confirm-open";
import { VIBE_LABEL } from "@/lib/client/format";
import type { QueueMode } from "@/lib/queue/build";

/**
 * The host's couch remote. Shows position and vibe, and the submitter only once
 * revealed on the TV: the host is playing too.
 */
export function Remote({ slug }: { slug: string }) {
  const { state, denied, load, send, live } = useWatch(slug);
  const [booted, setBooted] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    void load().finally(() => setBooted(true));
  }, [load]);

  const tap = async (c: Command) => {
    setBusy(c.cmd);
    if ("vibrate" in navigator) navigator.vibrate?.(10);
    await send(c);
    setBusy(null);
  };

  if (!booted) return <main className="min-h-dvh" />;
  if (denied || !state) {
    return (
      <Shell>
        <h1 className="font-display text-5xl leading-none">Host only</h1>
        <p className="mt-4 text-muted">Open your host link on this phone first, then come back here.</p>
        <Link href={`/p/${slug}`} className={buttonClass("secondary", "md", "mt-8")}>Back to the party</Link>
      </Shell>
    );
  }

  if (state.status === "ended" || state.status === "archived") {
    return (
      <Shell>
        <h1 className="font-display text-5xl leading-none">That&apos;s a wrap</h1>
        <Link href={`/p/${slug}/recap`} className={buttonClass("primary", "lg", "mt-8 w-full")}>See the recap</Link>
      </Shell>
    );
  }

  if (state.status === "collecting") return <RemoteReady state={state} tap={tap} busy={busy} />;

  const cur = state.current;
  const showWho = !state.settings.mystery || state.revealed;

  return (
    <Shell>
      <div className="flex items-baseline justify-between">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">
          <span className={live ? "text-accent" : "text-faint"}>●</span> Remote
        </p>
        <p className="font-mono text-sm text-muted tabular">
          {cur ? state.index + 1 : state.total} / {state.total}
        </p>
      </div>

      <section className="mt-6 min-h-28 border-y border-line py-5">
        {cur ? (
          <>
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">
              {cur.vibe ? VIBE_LABEL[cur.vibe] : "No vibe"}
              {cur.starred ? <span className="text-accent"> · ★ Hall of Fame</span> : null}
            </p>
            {showWho && cur.by ? (
              <p className="mt-3 flex items-center gap-3">
                <Avatar emoji={cur.by.emoji} color={cur.by.color} size={36} />
                <span className="font-display text-4xl leading-none">{cur.by.name}</span>
              </p>
            ) : (
              <p className="mt-3 font-display text-4xl leading-none text-muted">Who dropped this?</p>
            )}
          </>
        ) : (
          <p className="font-display text-4xl leading-none">That&apos;s the vault.</p>
        )}
      </section>

      <div className="mt-6 grid grid-cols-2 gap-2">
        <Button size="lg" className="h-24 text-lg" onClick={() => tap({ cmd: "prev" })} busy={busy === "prev"} disabled={state.index === 0}>
          ← Back
        </Button>
        <Button tone="primary" size="lg" className="h-24 text-lg" onClick={() => tap({ cmd: "next" })} busy={busy === "next"} disabled={!cur}>
          Next →
        </Button>
        <Button size="lg" onClick={() => tap({ cmd: "reveal" })} busy={busy === "reveal"} disabled={!cur || !state.settings.mystery}>
          {state.revealed ? "Hide" : "Reveal"}
        </Button>
        <Button size="lg" onClick={() => tap({ cmd: "star" })} busy={busy === "star"} disabled={!cur}>
          {cur?.starred ? "★ Unstar" : "☆ Star"}
        </Button>
        <Button size="lg" onClick={() => tap({ cmd: "flag" })} busy={busy === "flag"} disabled={!cur}>
          Broken, skip
        </Button>
        <Button size="lg" onClick={() => tap({ cmd: "qr" })} busy={busy === "qr"}>
          {state.settings.qr ? "Hide QR" : "Show QR"}
        </Button>
      </div>

      <section className="mt-10">
        <Eyebrow>Settings</Eyebrow>
        <Toggle checked={state.settings.mystery} onChange={() => tap({ cmd: "mystery" })} label="Mystery mode" />
        <Toggle checked={state.settings.hideRisky} onChange={(v) => tap({ cmd: "settings", settings: { hideRisky: v } })} label="Hide Risky" />
        <div className="py-4">
          <p className="mb-2 text-sm text-muted">Order for the rest of the night</p>
          <ModeChips value={state.settings.queueMode} onChange={(m: QueueMode) => tap({ cmd: "settings", settings: { queueMode: m } })} />
        </div>
      </section>

      <section className="mt-6 border-t border-line pt-4">
        <EndParty onEnd={() => tap({ cmd: "end" })} />
      </section>
    </Shell>
  );
}

function RemoteReady({ state, tap, busy }: { state: NonNullable<ReturnType<typeof useWatch>["state"]>; tap: (c: Command) => Promise<void>; busy: string | null }) {
  const [mode, setMode] = useState<QueueMode>(state.settings.queueMode);
  const [mystery, setMystery] = useState(state.settings.mystery);
  const [hideRisky, setHideRisky] = useState(state.settings.hideRisky);
  return (
    <Shell>
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">Watch night</p>
      <h1 className="mt-2 font-display text-6xl leading-none">Open the vault.</h1>
      <p className="mt-4 font-mono text-ink tabular">
        {state.totalInVault} <span className="text-muted">Reels locked in</span>
      </p>
      <div className="mt-8">
        <p className="mb-2 text-sm text-muted">Order</p>
        <ModeChips value={mode} onChange={setMode} />
      </div>
      <div className="mt-4">
        <Toggle checked={mystery} onChange={setMystery} label="Mystery mode" hint="Hide who dropped it until Reveal." />
        <Toggle checked={hideRisky} onChange={setHideRisky} label="Hide Risky" />
      </div>
      <ConfirmOpen
        meetupAt={state.meetupAt}
        className="mt-8 w-full"
        busy={busy === "start"}
        disabled={!state.totalInVault}
        label={state.totalInVault ? "Open the vault" : "Vault's empty"}
        onConfirm={() => tap({ cmd: "start", settings: { queueMode: mode, mystery, hideRisky }, confirmed: true })}
      />
      <p className="mt-3 text-sm text-faint">Opens on the TV. Nobody&apos;s phone gets the Reels.</p>
    </Shell>
  );
}

function EndParty({ onEnd }: { onEnd: () => void }) {
  const [sure, setSure] = useState(false);
  return sure ? (
    <div className="flex items-center gap-2">
      <p className="flex-1 text-sm text-muted">Ends watch night and opens the recap.</p>
      <Button tone="ghost" onClick={() => setSure(false)}>Cancel</Button>
      <Button tone="danger" onClick={onEnd}>End it</Button>
    </div>
  ) : (
    <button onClick={() => setSure(true)} className={cx("text-sm text-muted hover:text-ink")}>End the party…</button>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto min-h-dvh max-w-md px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">{children}</main>;
}
