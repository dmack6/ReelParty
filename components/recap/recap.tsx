"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar, cx, Eyebrow } from "@/components/ui/primitives";
import { api, ApiError, partyApi } from "@/lib/client/api";
import { VIBE_LABEL } from "@/lib/client/format";
import { VIBES } from "@/lib/db/types";
import type { Recap as RecapData, RecapReel } from "@/lib/recap";

export function Recap({ slug }: { slug: string }) {
  const [season, setSeason] = useState<number | null>(null);
  const [data, setData] = useState<RecapData | null>(null);
  const [err, setErr] = useState<{ code: string; message: string } | null>(null);

  useEffect(() => {
    setErr(null);
    api<RecapData>(`${partyApi(slug)}/recap${season ? `?season=${season}` : ""}`, { slug })
      .then(setData)
      .catch((e) => setErr(e instanceof ApiError ? { code: e.code, message: e.message } : { code: "error", message: "Couldn't load the recap." }));
  }, [slug, season]);

  if (err) {
    return (
      <Shell slug={slug}>
        <h1 className="font-display text-6xl leading-none">{err.code === "not_yet" ? "Not yet" : "Hm."}</h1>
        <p className="mt-4 text-muted">{err.message}</p>
      </Shell>
    );
  }
  if (!data) return <Shell slug={slug}><div className="h-14 w-2/3 rounded-sm bg-surface" /></Shell>;

  const { totals } = data;
  const vibeEntries = VIBES.map((v) => [v, data.vibes[v] ?? 0] as const).filter(([, n]) => n);
  const maxVibe = Math.max(1, ...vibeEntries.map(([, n]) => n));

  return (
    <Shell slug={slug}>
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">
        Reel Wrapped · Season {data.season.number}
      </p>
      <h1 className="mt-2 font-display text-6xl leading-[0.92]">
        {data.party.emoji} {data.party.name}
      </h1>
      {data.seasons.length > 1 ? (
        <div className="mt-4 flex flex-wrap gap-3 font-mono text-sm">
          {data.seasons.filter((s) => s.status === "ended" || s.status === "archived").map((s) => (
            <button key={s.number} onClick={() => setSeason(s.number)} className={cx(s.number === data.season.number ? "text-accent" : "text-muted hover:text-ink")}>
              S{s.number}
            </button>
          ))}
        </div>
      ) : null}

      <section className="mt-10 grid grid-cols-3 border-y border-line">
        <Big label="Reels" value={totals.reels} />
        <Big label="Watched" value={totals.watched} border />
        <Big label="Reactions" value={totals.reactions} border />
      </section>

      <section className="mt-12 flex flex-col">
        {data.topContributor ? (
          <Award title="Top dropper" member={data.topContributor.member} detail={`${data.topContributor.count} Reels`} />
        ) : null}
        {data.mostReacted ? <ReelAward title="Most reacted" reel={data.mostReacted} detail={`${data.mostReacted.topEmoji ?? ""} ${data.mostReacted.reactions}`} /> : null}
        {data.mostUpvoted ? <ReelAward title="Most upvoted" reel={data.mostUpvoted} detail={`★ ${data.mostUpvoted.votes}`} /> : null}
      </section>

      <section className="mt-12">
        <Eyebrow right={<span className="font-mono text-xs text-faint">{data.hallOfFame.length}</span>}>Hall of Fame</Eyebrow>
        {data.hallOfFame.length ? (
          <ol>{data.hallOfFame.map((r, i) => <Track key={r.id} n={i + 1} r={r} />)}</ol>
        ) : (
          <p className="mt-3 text-muted">Nobody pressed S. Tough crowd.</p>
        )}
      </section>

      {vibeEntries.length ? (
        <section className="mt-12">
          <Eyebrow>By vibe</Eyebrow>
          <ul>
            {vibeEntries.map(([v, n]) => (
              <li key={v} className="flex items-center gap-4 border-b border-line py-2.5">
                <span className="w-28 text-sm">{VIBE_LABEL[v]}</span>
                <span className="h-[3px] flex-1 bg-line">
                  <span className="block h-full bg-accent" style={{ width: `${(n / maxVibe) * 100}%` }} />
                </span>
                <span className="w-8 text-right font-mono text-sm tabular">{n}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-12">
        <Eyebrow>Everyone</Eyebrow>
        <ul>
          {data.perMember.map((p) => (
            <li key={p.member.id} className="flex items-center gap-3 border-b border-line py-3">
              <Avatar emoji={p.member.emoji} color={p.member.color} size={28} />
              <span className="min-w-0 flex-1 truncate">{p.member.name}</span>
              <span className="font-mono text-xs text-muted tabular">
                {p.drops} drops · {p.reactionsEarned} reactions{p.starred ? ` · ★${p.starred}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-12">
        <Eyebrow right={<span className="font-mono text-xs text-faint">{data.reels.length}</span>}>The whole vault</Eyebrow>
        <ol>{data.reels.map((r, i) => <Track key={r.id} n={i + 1} r={r} />)}</ol>
      </section>
    </Shell>
  );
}

function Shell({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto min-h-dvh max-w-xl px-6 pt-[max(2rem,env(safe-area-inset-top))] pb-20">
      <Link href={`/p/${slug}`} className="text-sm text-muted hover:text-ink">← Vault</Link>
      <div className="mt-6">{children}</div>
    </main>
  );
}

function Big({ label, value, border }: { label: string; value: number; border?: boolean }) {
  return (
    <div className={cx("py-4", border && "border-l border-line pl-4")}>
      <p className="font-mono text-4xl text-ink tabular">{value}</p>
      <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{label}</p>
    </div>
  );
}

function Award({ title, member, detail }: { title: string; member: { name: string; emoji: string; color: string }; detail: string }) {
  return (
    <div className="flex items-center gap-4 border-b border-line py-4">
      <span className="w-28 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{title}</span>
      <Avatar emoji={member.emoji} color={member.color} size={32} />
      <span className="flex-1 font-display text-3xl leading-none">{member.name}</span>
      <span className="font-mono text-sm text-ink">{detail}</span>
    </div>
  );
}

function ReelAward({ title, reel, detail }: { title: string; reel: RecapReel; detail: string }) {
  return (
    <a href={reel.url} target="_blank" rel="noreferrer noopener" className="group flex items-center gap-4 border-b border-line py-4">
      <span className="w-28 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{title}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-ink transition-colors duration-150 group-hover:text-accent">{reel.note ? `“${reel.note}”` : reel.shortcode ?? "A Reel"}</span>
        <span className="block text-sm text-muted">{reel.by ? `from ${reel.by.name}` : ""}</span>
      </span>
      <span className="font-mono text-sm text-ink">{detail}</span>
    </a>
  );
}

function Track({ n, r }: { n: number; r: RecapReel }) {
  return (
    <li className="border-b border-line">
      <a href={r.url} target="_blank" rel="noreferrer noopener" className="group flex items-baseline gap-3 py-3">
        <span className="w-6 font-mono text-xs text-faint tabular">{String(n).padStart(2, "0")}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-ink transition-colors duration-150 group-hover:text-accent">{r.note ? `“${r.note}”` : r.shortcode ?? "Reel"}</span>
          <span className="block text-sm text-muted">
            {[r.by?.name, r.vibe ? VIBE_LABEL[r.vibe] : null, r.starred ? "★" : null].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className="font-mono text-xs text-muted tabular">{r.reactions ? `${r.topEmoji ?? ""}${r.reactions}` : ""}</span>
      </a>
    </li>
  );
}
