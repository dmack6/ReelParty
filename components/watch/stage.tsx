"use client";

import { useEffect, useRef, useState } from "react";
import { Qr } from "@/components/watch/qr";
import type { TvReel } from "@/lib/watch/state";

const LOAD_TIMEOUT_MS = 10_000;

/**
 * The 9:16 stage. Renders at most two iframes, both keyed by reel id under the
 * same parent: the current one (visible) and the next one (preloading, hidden).
 * On Next, the preloaded iframe becomes current without remounting, so there's no
 * blank flash. The old one unmounts, which is the only way to stop its audio:
 * a cross-origin iframe can't be paused from outside.
 */
export function Stage({
  current,
  next,
  showName,
  heightVh = 84,
}: {
  current: TvReel;
  next: TvReel | null;
  showName: boolean;
  heightVh?: number;
}) {
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const [forced, setForced] = useState<Record<string, boolean>>({});
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const alive = useRef(new Set<string>());
  const loaded = useRef(new Set<string>());

  // Instagram's embed posts size messages to the parent once it renders. Any message
  // from an iframe we own counts as "it loaded something real".
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (!/^https:\/\/www\.instagram\.com$/.test(e.origin)) return;
      for (const [id, el] of frames.current) if (el.contentWindow === e.source) alive.current.add(id);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  // Timeout only for the current reel; a preloading one isn't judged until it's on stage.
  useEffect(() => {
    const id = current.id;
    if (!current.embedUrl) return;
    const t = setTimeout(() => {
      if (!alive.current.has(id) && !loaded.current.has(id)) setFailed((f) => ({ ...f, [id]: true }));
    }, LOAD_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [current.id, current.embedUrl]);

  const knownDead = (r: TvReel) => !r.embedUrl || r.health === "broken" || r.health === "private";
  const showFallback = (knownDead(current) && !forced[current.id]) || failed[current.id];

  const width = `calc(${heightVh}vh * 0.5625)`;
  const items = [current, next].filter((r): r is TvReel => Boolean(r && r.embedUrl && !knownDead(r)));

  return (
    <div className="relative overflow-hidden rounded-md border border-line bg-surface" style={{ height: `${heightVh}vh`, width }}>
      {items.map((r) => {
        const isCurrent = r.id === current.id;
        return (
          <iframe
            key={r.id}
            ref={(el) => {
              if (el) frames.current.set(r.id, el);
              else frames.current.delete(r.id);
            }}
            title={isCurrent ? "Now playing" : "Up next"}
            src={r.embedUrl!}
            onLoad={() => loaded.current.add(r.id)}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write"
            referrerPolicy="strict-origin-when-cross-origin"
            tabIndex={isCurrent ? 0 : -1}
            aria-hidden={!isCurrent}
            className="absolute inset-0 h-full w-full bg-base"
            style={{ visibility: isCurrent && !showFallback ? "visible" : "hidden", pointerEvents: isCurrent ? "auto" : "none" }}
          />
        );
      })}
      {showFallback ? (
        <Fallback reel={current} showName={showName} onTryAnyway={current.embedUrl ? () => { setForced((f) => ({ ...f, [current.id]: true })); setFailed((f) => ({ ...f, [current.id]: false })); } : undefined} />
      ) : null}
    </div>
  );
}

function Fallback({ reel, showName, onTryAnyway }: { reel: TvReel; showName: boolean; onTryAnyway?: () => void }) {
  const [left, setLeft] = useState(30);
  useEffect(() => {
    setLeft(30);
    const t = setInterval(() => setLeft((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [reel.id]);
  const who = showName && reel.by ? reel.by.name : "Whoever dropped this";
  return (
    <div className="absolute inset-0 flex flex-col justify-between p-[3vh]">
      <div>
        <p className="font-mono text-[1.4vh] uppercase tracking-[0.16em] text-danger">Instagram ate this one</p>
        <p className="mt-[1.5vh] font-display text-[4.2vh] leading-[1.05] text-ink">
          {who} has <span className="font-mono text-accent tabular">{left}</span> seconds to act it out.
        </p>
        {reel.creatorHandle || reel.caption ? (
          <div className="mt-[3vh] border-t border-line pt-[2vh] text-[1.8vh] text-muted">
            {reel.creatorHandle ? <p className="font-mono text-ink">@{reel.creatorHandle}</p> : null}
            {reel.caption ? <p className="mt-[0.8vh] line-clamp-4">{reel.caption}</p> : null}
          </div>
        ) : null}
      </div>
      <div className="flex items-end justify-between gap-[2vh]">
        <div>
          <p className="text-[1.6vh] text-muted">Or open it on a phone</p>
          {onTryAnyway ? (
            <button onClick={onTryAnyway} className="mt-[1vh] text-[1.6vh] text-muted underline decoration-line underline-offset-4 hover:text-ink">
              Try the embed anyway
            </button>
          ) : null}
        </div>
        <div className="rounded-sm border border-line p-[1vh]">
          <Qr value={reel.url} size={Math.round(typeof window === "undefined" ? 120 : window.innerHeight * 0.13)} />
        </div>
      </div>
    </div>
  );
}
