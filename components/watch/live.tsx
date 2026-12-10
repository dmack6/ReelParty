"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar, buttonClass, cx } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, partyApi } from "@/lib/client/api";
import { useChannel, useHintedPoll } from "@/lib/client/realtime";
import { VIBE_LABEL } from "@/lib/client/format";
import type { LiveState } from "@/lib/watch/state";
import type { MemberPublic } from "@/lib/vault/dto";

const REACTIONS = ["💀", "😭", "🔥", "🚩", "🤯"] as const;

/** Guest phone on watch night: send reactions to the TV, upvote what's playing. */
export function Live({ slug }: { slug: string }) {
  const toast = useToast();
  const [state, setState] = useState<LiveState | null>(null);
  const [me, setMe] = useState<MemberPublic | null>(null);
  const [status, setStatus] = useState<"loading" | "join" | "ok">("loading");
  const lastTap = useRef(0);
  const [burst, setBurst] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setState(await api<LiveState>(`${partyApi(slug)}/live`, { slug }));
      setStatus("ok");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setStatus("join");
    }
  }, [slug]);

  useEffect(() => {
    void load();
    api<{ me: MemberPublic | null }>(partyApi(slug), { slug }).then((s) => setMe(s.me)).catch(() => {});
  }, [load, slug]);

  const { live } = useHintedPoll(load, state?.channels.ctl ?? null, { fastMs: 3000 });
  const { send } = useChannel(state?.channels.fx ?? null, {}, me ? { key: me.id, meta: { name: me.name, emoji: me.emoji } } : undefined);

  const react = (e: string) => {
    const now = Date.now();
    if (now - lastTap.current < 180) return; // ~5 a second, max
    lastTap.current = now;
    if (!send) return toast("Not connected to the TV yet.");
    send("react", { e });
    setBurst(e);
    setTimeout(() => setBurst(null), 160);
    navigator.vibrate?.(8);
  };

  const vote = async () => {
    if (!state?.reelId) return;
    try {
      setState(await api<LiveState>(`${partyApi(slug)}/live`, { slug, body: { reelId: state.reelId, on: !state.voted } }));
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Vote didn't go through.");
      void load();
    }
  };

  if (status === "loading") return <main className="min-h-dvh" />;
  if (status === "join") {
    return (
      <Shell>
        <h1 className="font-display text-5xl leading-none">Join first</h1>
        <p className="mt-4 text-muted">Open the party, join (or get back in), then scan the TV again.</p>
        <Link href={`/p/${slug}`} className={buttonClass("primary", "lg", "mt-8 w-full")}>Open the party</Link>
      </Shell>
    );
  }
  if (!state) return null;

  if (state.status !== "watching") {
    return (
      <Shell>
        <h1 className="font-display text-5xl leading-none">{state.status === "collecting" ? "Not started yet" : "That's a wrap"}</h1>
        <p className="mt-4 text-muted">{state.status === "collecting" ? "This page wakes up when the host opens the vault." : "The recap's ready."}</p>
        {state.status !== "collecting" ? (
          <Link href={`/p/${slug}/recap`} className={buttonClass("primary", "lg", "mt-8 w-full")}>See the recap</Link>
        ) : null}
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="flex items-baseline justify-between">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">
          <span className={live ? "text-accent" : "text-faint"}>●</span> {live ? "Live" : "Connecting"}
        </p>
        <p className="font-mono text-sm text-muted tabular">
          {state.reelId ? state.index + 1 : state.total} / {state.total}
        </p>
      </div>

      <section className="mt-6 border-y border-line py-5">
        {state.reelId ? (
          <>
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">{state.vibe ? VIBE_LABEL[state.vibe] : "Now playing"}</p>
            {state.by ? (
              <p className="mt-3 flex items-center gap-3">
                <Avatar emoji={state.by.emoji} color={state.by.color} size={36} />
                <span className="font-display text-4xl leading-none">{state.by.name}</span>
              </p>
            ) : (
              <p className="mt-3 font-display text-4xl leading-none text-muted">Who dropped this?</p>
            )}
          </>
        ) : (
          <p className="font-display text-4xl leading-none">That&apos;s the vault.</p>
        )}
      </section>

      <div className="mt-8 grid grid-cols-5 gap-2">
        {REACTIONS.map((e) => (
          <button
            key={e}
            onClick={() => react(e)}
            aria-label={`React ${e}`}
            className={cx(
              "grid aspect-square place-items-center rounded-md border text-4xl transition-[border-color,opacity] duration-120 select-none active:opacity-70",
              burst === e ? "border-accent" : "border-line",
            )}
          >
            {e}
          </button>
        ))}
      </div>

      <button
        onClick={vote}
        disabled={!state.reelId}
        className={cx(
          "mt-4 flex h-16 w-full items-center justify-between rounded-md border px-5 transition-colors duration-150 disabled:opacity-50",
          state.voted ? "border-accent text-ink" : "border-line text-muted hover:border-line-strong",
        )}
      >
        <span>{state.voted ? "★ You upvoted this" : "☆ Upvote this one"}</span>
        <span className="font-mono tabular">{state.votes}</span>
      </button>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto min-h-dvh max-w-md px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">{children}</main>;
}
