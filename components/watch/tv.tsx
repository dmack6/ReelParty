"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar, Button, buttonClass, Chip, cx, Toggle } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { Qr } from "@/components/watch/qr";
import { Stage } from "@/components/watch/stage";
import { ConfirmOpen } from "@/components/watch/confirm-open";
import { api, ApiError, partyApi } from "@/lib/client/api";
import { getParty, rememberParty } from "@/lib/client/store";
import { useChannel, useHintedPoll } from "@/lib/client/realtime";
import { VIBE_LABEL } from "@/lib/client/format";
import type { TvState } from "@/lib/watch/state";
import type { QueueMode } from "@/lib/queue/build";

export const QUEUE_MODES: { id: QueueMode; label: string; hint: string }[] = [
  { id: "round_robin", label: "Fair mix", hint: "Takes turns so nobody hogs the screen" },
  { id: "vibe_chapters", label: "Vibe chapters", hint: "Wholesome first, chaos last" },
  { id: "chronological", label: "Time capsule", hint: "In the order they were dropped" },
  { id: "shuffle", label: "Shuffle", hint: "Pure chaos" },
];

const REACTIONS = ["💀", "😭", "🔥", "🚩", "🤯"] as const;
type Particle = { id: number; emoji: string; x: number; drift: number };

export type Command =
  | { cmd: "start" | "restart"; settings?: Record<string, unknown>; confirmed: true }
  | { cmd: "next" | "prev" | "reveal" | "star" | "flag" | "mystery" | "qr" | "end" }
  | { cmd: "goto"; index: number }
  | { cmd: "settings"; settings: Record<string, unknown> };

/** Shared by the TV and the remote: fetch state, send commands, handle version races. */
export function useWatch(slug: string) {
  const toast = useToast();
  const [state, setState] = useState<TvState | null>(null);
  const [denied, setDenied] = useState(false);
  const versionRef = useRef<number | undefined>(undefined);

  const load = useCallback(async () => {
    try {
      const s = await api<TvState>(`${partyApi(slug)}/watch`, { slug });
      versionRef.current = s.version;
      setState(s);
      setDenied(false);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) setDenied(true);
    }
  }, [slug]);

  const { live } = useHintedPoll(load, state?.channels.ctl ?? null);

  const send = useCallback(
    async (c: Command) => {
      try {
        const s = await api<TvState>(`${partyApi(slug)}/watch`, { slug, body: { ...c, expectedVersion: versionRef.current } });
        versionRef.current = s.version;
        setState(s);
      } catch (e) {
        if (e instanceof ApiError && e.code === "stale" && e.extra.state) {
          const s = e.extra.state as TvState;
          versionRef.current = s.version;
          setState(s);
        } else toast(e instanceof ApiError ? e.message : "That didn't go through.", "danger");
      }
    },
    [slug, toast],
  );

  return { state, denied, load, send, live };
}

export function Tv({ slug }: { slug: string }) {
  const { state, denied, load, send, live } = useWatch(slug);
  const [booted, setBooted] = useState(false);

  useEffect(() => {
    void load().finally(() => setBooted(true));
  }, [load]);

  if (!booted) return <div className="h-dvh bg-base" />;
  if (denied) return <Pairing slug={slug} onPaired={load} />;
  if (!state) return <Centered title="Can't reach the party" body="Check the connection and reload." />;
  if (state.status === "ended" || state.status === "archived") {
    return (
      <Centered title="That's a wrap" body="The party's over. The recap's ready.">
        <Link href={`/p/${slug}/recap`} className={buttonClass("primary", "lg", "mt-[4vh]")}>
          See the recap
        </Link>
      </Centered>
    );
  }
  if (state.status === "collecting" || state.total === 0 && state.index === 0 && !state.current) {
    return <Ready slug={slug} state={state} send={send} />;
  }
  return <Theater slug={slug} state={state} send={send} live={live} />;
}

function Centered({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <main className="flex h-dvh flex-col items-center justify-center px-[6vw] text-center">
      <h1 className="font-display text-[9vh] leading-none">{title}</h1>
      <p className="mt-[2vh] max-w-[60ch] text-[2.4vh] text-muted">{body}</p>
      {children}
    </main>
  );
}

/* ---------- Pairing: a TV that isn't signed in as host ---------- */

function Pairing({ slug, onPaired }: { slug: string; onPaired: () => Promise<void> }) {
  const [code, setCode] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const fresh = useCallback(async () => {
    try {
      const r = await api<{ code: string; token: string }>(`${partyApi(slug)}/screen`, { method: "PUT", body: {} });
      rememberParty({ slug, hostToken: r.token });
      setCode(r.code);
      setErr(null);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Couldn't get a code.");
    }
  }, [slug]);

  useEffect(() => {
    void fresh();
    const renew = setInterval(fresh, 9 * 60_000); // codes last 10 minutes
    return () => clearInterval(renew);
  }, [fresh]);

  useEffect(() => {
    if (!code) return;
    const t = setInterval(async () => {
      if (!getParty(slug)?.hostToken) return;
      try {
        const r = await api<{ paired: boolean }>(`${partyApi(slug)}/screen`, { slug });
        if (r.paired) {
          clearInterval(t);
          await onPaired();
        }
      } catch {
        /* keep polling */
      }
    }, 3000);
    return () => clearInterval(t);
  }, [code, slug, onPaired]);

  return (
    <main className="flex h-dvh flex-col items-center justify-center px-[6vw] text-center">
      <p className="font-mono text-[1.8vh] uppercase tracking-[0.2em] text-muted">Pair this screen</p>
      <p className="mt-[3vh] font-mono text-[16vh] leading-none tracking-[0.2em] text-ink">{code ?? "······"}</p>
      <p className="mt-[4vh] max-w-[56ch] text-[2.4vh] text-muted">
        On the host&apos;s phone: open the party → <span className="text-ink">Host</span> → <span className="text-ink">Pair a TV</span> → type this code.
      </p>
      <p className="mt-[1.5vh] text-[1.8vh] text-faint">Or open the host link on this computer once.</p>
      {err ? <p className="mt-[3vh] text-[2vh] text-danger">{err}</p> : null}
    </main>
  );
}

/* ---------- Ready: set the night up, then open the vault ---------- */

function Ready({ slug, state, send }: { slug: string; state: TvState; send: (c: Command) => Promise<void> }) {
  const [mode, setMode] = useState<QueueMode>(state.settings.queueMode);
  const [hideRisky, setHideRisky] = useState(state.settings.hideRisky);
  const [unwatched, setUnwatched] = useState(state.settings.unwatchedOnly);
  const [mystery, setMystery] = useState(state.settings.mystery);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    await send({ cmd: state.status === "watching" ? "restart" : "start", settings: { queueMode: mode, hideRisky, unwatchedOnly: unwatched, mystery }, confirmed: true });
    setBusy(false);
  };

  return (
    <main className="mx-auto grid h-dvh max-w-[1400px] grid-cols-[1.1fr_1fr] items-center gap-[6vw] px-[6vw]">
      <section>
        <p className="font-mono text-[1.8vh] uppercase tracking-[0.2em] text-muted">Watch night</p>
        <h1 className="mt-[1.5vh] font-display text-[13vh] leading-[0.9]">Open the vault.</h1>
        <p className="mt-[3vh] font-mono text-[3vh] text-ink tabular">
          {state.totalInVault} <span className="text-muted">Reels locked in</span>
        </p>
        <p className="mt-[1vh] text-[2.2vh] text-muted">Once it&apos;s open, everyone&apos;s drops play here. Nobody&apos;s phone gets them.</p>
      </section>
      <section className="flex flex-col gap-[2.5vh]">
        <div>
          <p className="mb-[1.2vh] text-[1.8vh] text-muted">Order</p>
          <div className="grid grid-cols-2 gap-[1vh]">
            {QUEUE_MODES.map((m) => (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                aria-pressed={mode === m.id}
                className={cx("rounded-sm border p-[1.6vh] text-left transition-colors duration-150", mode === m.id ? "border-accent" : "border-line hover:border-line-strong")}
              >
                <span className="block text-[2.2vh] text-ink">{m.label}</span>
                <span className="mt-[0.4vh] block text-[1.6vh] text-muted">{m.hint}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="text-[2vh]">
          <Toggle checked={mystery} onChange={setMystery} label="Mystery mode" hint="Hide who dropped it until you press R." />
          <Toggle checked={hideRisky} onChange={setHideRisky} label="Hide Risky" hint="For when someone's parents are on the couch." />
          <Toggle checked={unwatched} onChange={setUnwatched} label="Unwatched only" hint="For night two." />
        </div>
        <ConfirmOpen
          meetupAt={state.status === "collecting" ? state.meetupAt : null}
          className="text-[2.2vh] [&_button]:h-[7vh]"
          disabled={!state.totalInVault}
          busy={busy}
          label={state.totalInVault ? (state.status === "watching" ? "Restart with these settings" : "Open the vault") : "Vault's empty"}
          onConfirm={start}
        />
        <p className="text-center font-mono text-[1.5vh] text-faint">Remote: {typeof window !== "undefined" ? `${window.location.host}/p/${slug}/remote` : ""}</p>
      </section>
    </main>
  );
}

/* ---------- Theater ---------- */

function Theater({ slug, state, send, live }: { slug: string; state: TvState; send: (c: Command) => Promise<void>; live: boolean }) {
  const [particles, setParticles] = useState<Particle[]>([]);
  const pending = useRef(new Map<string, Record<string, number>>());
  const pid = useRef(1);
  const [origin, setOrigin] = useState("");
  const [guests, setGuests] = useState(0);
  useEffect(() => setOrigin(window.location.origin), []);

  const cur = state.current;
  const showWho = !state.settings.mystery || state.revealed;

  // Reactions from phones: float them up and count them for the recap.
  const addReaction = useCallback(
    (emoji: string) => {
      if (!REACTIONS.includes(emoji as (typeof REACTIONS)[number])) return;
      const id = pid.current++;
      setParticles((p) => [...p.slice(-40), { id, emoji, x: 62 + Math.random() * 32, drift: (Math.random() - 0.5) * 120 }]);
      setTimeout(() => setParticles((p) => p.filter((x) => x.id !== id)), 2800);
      if (cur) {
        const c = pending.current.get(cur.id) ?? {};
        c[emoji] = (c[emoji] ?? 0) + 1;
        pending.current.set(cur.id, c);
      }
    },
    [cur],
  );
  const { present } = useChannel(state.channels.fx, { react: (p) => typeof p.e === "string" && addReaction(p.e) });
  useEffect(() => setGuests(present.length), [present]);

  // Flush reaction counts every 10s and when leaving.
  useEffect(() => {
    const flush = () => {
      if (!pending.current.size) return;
      const batches = [...pending.current.entries()].map(([reelId, counts]) => ({ reelId, counts }));
      pending.current.clear();
      void api(`${partyApi(slug)}/reactions`, { slug, body: { batches } }).catch(() => {});
    };
    const t = setInterval(flush, 10_000);
    window.addEventListener("pagehide", flush);
    return () => {
      clearInterval(t);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [slug]);

  // Keyboard. Clicking play moves focus into Instagram's iframe, which would swallow
  // our keys, so focus is pulled back to the page shortly after.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "arrowright" || k === " ") (e.preventDefault(), void send({ cmd: "next" }));
      else if (k === "arrowleft") (e.preventDefault(), void send({ cmd: "prev" }));
      else if (k === "r") void send({ cmd: "reveal" });
      else if (k === "s") void send({ cmd: "star" });
      else if (k === "q") void send({ cmd: "qr" });
      else if (k === "m") void send({ cmd: "mystery" });
      else if (k === "f") {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen?.().catch(() => {});
      }
    };
    const onBlur = () =>
      setTimeout(() => {
        if (document.activeElement instanceof HTMLIFrameElement) {
          document.activeElement.blur();
          window.focus();
        }
      }, 400);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onBlur);
    };
  }, [send]);

  if (!cur) {
    return (
      <Centered title="That's the vault." body={`${state.total} Reels. Not bad.`}>
        <div className="mt-[4vh] flex gap-[1.5vh]">
          <Button size="lg" onClick={() => send({ cmd: "prev" })}>
            Back one
          </Button>
          <EndButton onEnd={() => send({ cmd: "end" })} />
        </div>
        <p className="mt-[3vh] text-[1.8vh] text-faint">Ending it opens the recap for everyone.</p>
      </Centered>
    );
  }

  const pct = state.total ? ((state.index + 1) / state.total) * 100 : 0;

  return (
    <main className="relative grid h-dvh grid-cols-[1fr_auto_1fr] items-center gap-[3.5vw] overflow-hidden px-[3.5vw]">
      {/* progress hairline */}
      <div className="absolute inset-x-0 top-0 h-[3px] bg-line">
        <div className="h-full bg-accent transition-[width] duration-150" style={{ width: `${pct}%` }} />
      </div>

      {/* Left: where we are */}
      <section className="flex h-[84vh] flex-col justify-between">
        <div>
          <p className="font-mono text-[1.6vh] uppercase tracking-[0.2em] text-muted">Reel</p>
          <p className="font-mono text-[9vh] leading-none text-ink tabular">
            {state.index + 1}
            <span className="text-[4vh] text-faint"> / {state.total}</span>
          </p>
          {cur.vibe ? (
            <p className="mt-[3vh] inline-block border border-line px-[1.4vh] py-[0.6vh] font-mono text-[1.8vh] uppercase tracking-[0.16em] text-ink">
              {VIBE_LABEL[cur.vibe]}
            </p>
          ) : null}
          {cur.starred ? <p className="mt-[2vh] font-mono text-[1.8vh] uppercase tracking-[0.16em] text-accent">★ Hall of Fame</p> : null}
        </div>
        <div className="text-[1.6vh] text-faint">
          <p className="text-muted">Click ▶ on the Reel to play</p>
          <p className="mt-[1.2vh] font-mono leading-relaxed">
            → next · ← back · R reveal · S star · F fullscreen · Q code
          </p>
          <p className="mt-[1.2vh] font-mono">
            <span className={live ? "text-accent" : "text-faint"}>●</span> {live ? "Live" : "Polling"}
            {guests ? ` · ${guests} on phones` : ""}
          </p>
        </div>
      </section>

      {/* Center: the Reel */}
      <Stage current={cur} next={state.next} showName={showWho} />

      {/* Right: who, why */}
      <section className="flex h-[84vh] flex-col justify-between">
        <AnimatePresence mode="wait" initial={false}>
          {showWho ? (
            <motion.div key={`who-${cur.id}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}>
              <p className="font-mono text-[1.6vh] uppercase tracking-[0.2em] text-muted">Dropped by</p>
              {cur.by ? (
                <div className="mt-[1.5vh] flex items-center gap-[1.5vh]">
                  <Avatar emoji={cur.by.emoji} color={cur.by.color} size={Math.round(window.innerHeight * 0.07)} />
                  <span className="font-display text-[7vh] leading-none">{cur.by.name}</span>
                </div>
              ) : (
                <p className="mt-[1.5vh] font-display text-[6vh] leading-none text-muted">Someone who left</p>
              )}
              {cur.cosigners.length ? (
                <p className="mt-[1.5vh] text-[1.9vh] text-muted">+1 from {cur.cosigners.map((c) => c.name).join(", ")}</p>
              ) : null}
              {cur.dedication ? (
                <p className="mt-[4vh] text-[2.4vh] text-ink">
                  <span className="font-mono text-[1.6vh] uppercase tracking-[0.2em] text-muted">For </span>
                  {cur.dedication}
                </p>
              ) : null}
              {cur.note ? <p className="mt-[3vh] font-display text-[4vh] italic leading-[1.1] text-ink">&ldquo;{cur.note}&rdquo;</p> : null}
            </motion.div>
          ) : (
            <motion.div key={`mystery-${cur.id}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
              <p className="font-display text-[8vh] leading-[0.95] text-ink">Who dropped this?</p>
              <p className="mt-[2vh] font-mono text-[1.8vh] uppercase tracking-[0.2em] text-muted">Press R to reveal</p>
            </motion.div>
          )}
        </AnimatePresence>

        {state.settings.qr && origin ? (
          <div className="flex items-end gap-[1.5vh] self-end">
            <div className="text-right text-[1.6vh] text-muted">
              <p className="text-ink">React from your phone</p>
              <p className="font-mono text-faint">Q to hide</p>
            </div>
            <div className="rounded-sm border border-line p-[1vh]">
              <Qr value={`${origin}/p/${slug}/live`} size={Math.round(window.innerHeight * 0.14)} />
            </div>
          </div>
        ) : (
          <span />
        )}
      </section>

      {/* Reactions */}
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        {particles.map((p) => (
          <span key={p.id} className="rp-float absolute bottom-[4vh] text-[6vh]" style={{ left: `${p.x}%`, ["--drift" as string]: `${p.drift}px` }}>
            {p.emoji}
          </span>
        ))}
      </div>
    </main>
  );
}

/** Settings chips reused by the remote. */
export function ModeChips({ value, onChange }: { value: QueueMode; onChange: (m: QueueMode) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {QUEUE_MODES.map((m) => (
        <Chip key={m.id} active={value === m.id} onClick={() => onChange(m.id)}>
          {m.label}
        </Chip>
      ))}
    </div>
  );
}

function EndButton({ onEnd }: { onEnd: () => void }) {
  const [sure, setSure] = useState(false);
  return sure ? (
    <>
      <Button size="lg" onClick={() => setSure(false)}>Not yet</Button>
      <Button tone="danger" size="lg" onClick={onEnd}>Yes, end it</Button>
    </>
  ) : (
    <Button tone="primary" size="lg" onClick={() => setSure(true)}>
      End the party
    </Button>
  );
}
