"use client";

import { useCallback, useEffect, useState } from "react";
import { Avatar, Button, buttonClass, cx, Eyebrow } from "@/components/ui/primitives";
import { copyText, useToast } from "@/components/ui/toast";
import { api, ApiError, partyApi } from "@/lib/client/api";
import { countdown, hypeLine, meetupLabel, pad2, timeAgo, VIBE_LABEL, vibePhrase } from "@/lib/client/format";
import { VIBES } from "@/lib/db/types";
import { AddSheet, readClipboard } from "@/components/party/add-sheet";
import { MyDrops } from "@/components/party/my-drops";
import { YouSheet } from "@/components/party/you-sheet";
import { HostSheet } from "@/components/party/host-sheet";
import type { MemberPublic, Shell, VaultDashboard } from "@/components/party/types";

type Panel = null | "add" | "drops" | "you" | "install" | "host";

export function VaultScreen({
  slug,
  shell,
  isHost,
  pendingAdd,
  clearPendingAdd,
  onJoinAsPlayer,
}: {
  slug: string;
  shell: Shell;
  isHost: boolean;
  pendingAdd: string | null;
  clearPendingAdd: () => void;
  onJoinAsPlayer: () => void;
}) {
  const toast = useToast();
  const [dash, setDash] = useState<VaultDashboard | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [addText, setAddText] = useState("");
  const [pendingClaims, setPendingClaims] = useState(0);

  const load = useCallback(async () => {
    try {
      setDash(await api<VaultDashboard>(`${partyApi(slug)}/vault`, { slug }));
      setErr(null);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Couldn't load the vault.");
    }
  }, [slug]);

  // Load, then refresh every 30s while the tab is visible (and on return to it).
  useEffect(() => {
    void load();
    const t = setInterval(() => document.visibilityState === "visible" && void load(), 30_000);
    const onVis = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load]);

  // Arrived via the iOS Shortcut or Android share target: open the add sheet prefilled.
  useEffect(() => {
    if (pendingAdd && dash?.me) {
      setAddText(pendingAdd);
      setPanel("add");
      clearPendingAdd();
    }
  }, [pendingAdd, dash?.me, clearPendingAdd]);

  // Tap 1 of 2: read the clipboard inside the tap, open the sheet already filled.
  const startAdd = async () => {
    const text = await readClipboard();
    setAddText(text ?? "");
    setPanel("add");
  };

  if (!dash) {
    return (
      <main className="mx-auto max-w-xl px-6 pt-[max(3rem,env(safe-area-inset-top))]">
        {err ? (
          <>
            <p className="text-muted">{err}</p>
            <Button className="mt-4" onClick={load}>Try again</Button>
          </>
        ) : (
          <div aria-busy className="h-14 w-2/3 rounded-sm bg-surface" />
        )}
      </main>
    );
  }

  const membersById = new Map(dash.members.map((m) => [m.id, m]));
  const collecting = dash.season.status === "collecting";
  const canDrop = Boolean(dash.me) && (dash.season.status === "collecting" || dash.season.status === "watching");

  return (
    <main className="mx-auto max-w-xl px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-36">
      {/* Masthead */}
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">
            Season {dash.season.number} · {dash.season.locked ? "Vault locked" : "Vault open"}
          </p>
          <h1 className="mt-2 font-display text-6xl leading-[0.92] break-words">
            {dash.party.emoji} {dash.party.name}
          </h1>
        </div>
        <nav className="flex shrink-0 flex-col items-end gap-1 pt-1 text-sm">
          {dash.me ? (
            <button onClick={() => setPanel("you")} className="flex items-center gap-2 text-muted hover:text-ink" aria-label="You">
              <Avatar emoji={dash.me.emoji} color={dash.me.color} size={28} />
            </button>
          ) : null}
          {isHost ? (
            <button onClick={() => setPanel("host")} className="font-mono text-xs uppercase tracking-[0.14em] text-muted hover:text-ink">
              Host{pendingClaims ? <span className="text-accent"> · {pendingClaims}</span> : null}
            </button>
          ) : null}
        </nav>
      </header>

      {dash.season.status === "watching" ? (
        <a href={`/p/${slug}/live`} className="mt-8 flex items-center justify-between border-y border-accent/60 py-4 transition-colors duration-150 hover:border-accent">
          <span>
            <span className="font-mono text-xs uppercase tracking-[0.14em] text-accent">● Watch night is on</span>
            <span className="mt-1 block text-ink">React from your phone</span>
          </span>
          <span className="text-accent">→</span>
        </a>
      ) : dash.season.status === "ended" ? (
        <a href={`/p/${slug}/recap`} className="mt-8 flex items-center justify-between border-y border-line py-4 transition-colors duration-150 hover:border-line-strong">
          <span>
            <span className="font-mono text-xs uppercase tracking-[0.14em] text-muted">That&apos;s a wrap</span>
            <span className="mt-1 block text-ink">See the recap</span>
          </span>
          <span className="text-muted">→</span>
        </a>
      ) : (
        <>
          <Countdown meetupAt={dash.season.meetupAt} slug={slug} />
          {isHost && collecting ? (
            <a href={`/p/${slug}/watch`} className="mt-3 inline-block text-sm text-muted hover:text-ink">
              Host: start watch night early →
            </a>
          ) : null}
        </>
      )}

      {/* Meter */}
      <section className="mt-10 grid grid-cols-3 border-y border-line">
        <Stat label="Reels" value={String(dash.stats.total)} />
        <Stat label="Runtime" value={`~${dash.stats.estMinutes}m`} border />
        <Stat label="Droppers" value={`${dash.stats.contributors}/${dash.members.length}`} border />
      </section>
      <VibeBar vibes={dash.vibes} total={dash.stats.total} />

      {!dash.me ? (
        <div className="mt-8 border-y border-line py-4">
          <p className="text-muted">You&apos;re hosting, not playing.</p>
          <button onClick={onJoinAsPlayer} className="mt-1 text-ink underline decoration-line underline-offset-4 hover:decoration-accent">
            Join as a player
          </button>
        </div>
      ) : null}

      {/* Leaderboard */}
      <section className="mt-12">
        <Eyebrow>Leaderboard</Eyebrow>
        <ol>
          {dash.leaderboard.map((row) => {
            const m = membersById.get(row.memberId);
            if (!m) return null;
            return (
              <li key={row.memberId} className="flex items-center gap-3 border-b border-line py-3">
                <span className="w-5 font-mono text-sm text-faint tabular">{row.rank}</span>
                <Avatar emoji={m.emoji} color={m.color} size={28} />
                <span className={cx("min-w-0 flex-1 truncate", dash.me?.id === m.id && "text-accent")}>{m.name}</span>
                {row.badge ? <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted">{row.badge}</span> : null}
                <span className="w-8 text-right font-mono text-ink tabular">{row.count}</span>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Activity */}
      <section className="mt-12">
        <Eyebrow>Latest</Eyebrow>
        {dash.activity.length ? (
          <ul>
            {dash.activity.slice(0, 12).map((a, i) => (
              <ActivityRow key={`${a.at}-${i}`} who={membersById.get(a.memberId)} kind={a.kind} vibe={a.vibe} at={a.at} />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-muted">Vault&apos;s empty. Someone go first.</p>
        )}
      </section>

      {/* Vault mode off: it's an open playlist, so show it. */}
      {dash.allReels && dash.season.status !== "ended" ? (
        <section className="mt-12">
          <Eyebrow right={<span className="font-mono text-xs text-faint">{dash.allReels.length}</span>}>Everything so far</Eyebrow>
          <ol>
            {dash.allReels.map((r) => (
              <li key={r.id} className="border-b border-line">
                <a href={r.url} target="_blank" rel="noreferrer noopener" className="group flex items-baseline gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-ink transition-colors duration-150 group-hover:text-accent">{r.note ? `“${r.note}”` : r.shortcode ?? "Reel"}</span>
                    <span className="block text-sm text-muted">{[r.by?.name, r.vibe ? VIBE_LABEL[r.vibe] : null].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="font-mono text-xs text-faint">{timeAgo(r.submittedAt)}</span>
                </a>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {/* Group chat */}
      <Hype dash={dash} slug={slug} onCopied={(ok) => toast(ok ? "Copied. Go stir the group chat." : "Couldn't copy.")} />

      <footer className="mt-12 flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-4 text-sm text-muted">
        {dash.me ? (
          <button onClick={() => setPanel("drops")} className="hover:text-ink">
            My drops <span className="font-mono text-faint">{dash.myDrops.length}</span>
          </button>
        ) : null}
        <button onClick={() => setPanel("install")} className="hover:text-ink">Faster drops</button>
        {dash.season.meetupAt ? (
          <a href={`/p/${slug}/calendar.ics`} className="hover:text-ink">Add to calendar</a>
        ) : null}
      </footer>

      {/* Thumb-zone action bar */}
      {canDrop ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-base/95 px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-xl gap-2">
            <Button tone="primary" size="lg" className="flex-1" onClick={startAdd}>
              Paste a Reel
            </Button>
          </div>
        </div>
      ) : !collecting && dash.me ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-base/95 px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-center text-sm text-muted">
          The vault&apos;s closed for this round.
        </div>
      ) : null}

      {dash.me ? (
        <>
          <AddSheet
            slug={slug}
            open={panel === "add"}
            onClose={() => setPanel(null)}
            initialText={addText}
            members={dash.members}
            meId={dash.me.id}
            nsfwEnabled={dash.party.nsfwEnabled}
            vaultLocked={dash.season.locked}
            onAdded={() => void load()}
          />
          <MyDrops
            slug={slug}
            open={panel === "drops"}
            onClose={() => setPanel(null)}
            drops={dash.myDrops}
            members={dash.members}
            nsfwEnabled={dash.party.nsfwEnabled}
            editable={collecting}
            onChanged={() => void load()}
          />
        </>
      ) : null}
      <YouSheet slug={slug} open={panel === "you" || panel === "install"} onClose={() => setPanel(null)} me={dash.me} initialTab={panel === "install" ? "install" : "you"} />
      {isHost ? <HostSheet slug={slug} open={panel === "host"} onClose={() => setPanel(null)} onPendingCount={setPendingClaims} /> : null}
    </main>
  );
}

function Stat({ label, value, border }: { label: string; value: string; border?: boolean }) {
  return (
    <div className={cx("py-4", border && "border-l border-line pl-4")}>
      <p className="font-mono text-3xl text-ink tabular">{value}</p>
      <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{label}</p>
    </div>
  );
}

function VibeBar({ vibes, total }: { vibes: VaultDashboard["vibes"]; total: number }) {
  const entries = VIBES.map((v) => [v, vibes[v] ?? 0] as const).filter(([, n]) => n > 0);
  if (!entries.length || !total) return null;
  return (
    <p className="mt-3 font-mono text-xs leading-relaxed text-muted">
      {entries.map(([v, n], i) => (
        <span key={v}>
          {i ? <span className="text-faint"> · </span> : null}
          {VIBE_LABEL[v]} <span className="text-ink">{n}</span>
        </span>
      ))}
    </p>
  );
}

function Countdown({ meetupAt, slug }: { meetupAt: string | null; slug: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (!meetupAt) {
    return <p className="mt-6 text-sm text-muted">No watch night date yet.</p>;
  }
  const c = now === null ? null : countdown(meetupAt, now);
  return (
    <section className="mt-8">
      <div className="flex items-baseline justify-between">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">Watch night</p>
        <a href={`/p/${slug}/calendar.ics`} className="text-sm text-muted hover:text-ink">
          {meetupLabel(meetupAt)} ↓
        </a>
      </div>
      <p className="mt-2 font-mono text-4xl text-ink tabular sm:text-5xl" aria-live="off">
        {c === null ? (
          <span className="text-faint">--d --h --m --s</span>
        ) : c.past ? (
          <span className="text-accent">It&apos;s tonight. Or it was.</span>
        ) : (
          <>
            {c.days}
            <span className="text-faint">d </span>
            {pad2(c.hours)}
            <span className="text-faint">h </span>
            {pad2(c.minutes)}
            <span className="text-faint">m </span>
            {pad2(c.seconds)}
            <span className="text-faint">s</span>
          </>
        )}
      </p>
    </section>
  );
}

function ActivityRow({ who, kind, vibe, at }: { who: MemberPublic | undefined; kind: string; vibe: VaultDashboard["activity"][number]["vibe"]; at: string }) {
  const name = who?.name ?? "Someone";
  const text = kind === "joined" ? "joined" : kind === "cosigned" ? "+1'd a drop" : `locked in ${vibePhrase(vibe)}`;
  return (
    <li className="flex items-center gap-3 border-b border-line py-3 text-sm">
      {who ? <Avatar emoji={who.emoji} color={who.color} size={24} /> : <span className="w-6" />}
      <span className="min-w-0 flex-1 truncate">
        <span className="text-ink">{name}</span> <span className="text-muted">{text}</span>
      </span>
      <span className="font-mono text-xs text-faint">{timeAgo(at)}</span>
    </li>
  );
}

function Hype({ dash, slug, onCopied }: { dash: VaultDashboard; slug: string; onCopied: (ok: boolean) => void }) {
  const [line, setLine] = useState("");
  useEffect(() => {
    setLine(hypeLine({ name: dash.party.name, total: dash.stats.total, meetupAt: dash.season.meetupAt, inviteUrl: `${window.location.origin}/p/${slug}` }));
  }, [dash.party.name, dash.stats.total, dash.season.meetupAt, slug]);
  if (!line) return null;
  return (
    <section className="mt-12">
      <Eyebrow>Send this to the group chat</Eyebrow>
      <p className="mt-3 text-ink">{line}</p>
      <div className="mt-3 flex gap-2">
        <Button onClick={async () => onCopied(await copyText(line))}>Copy</Button>
        {typeof navigator !== "undefined" && "share" in navigator ? (
          <button
            className={buttonClass("ghost")}
            onClick={() => navigator.share({ text: line }).catch(() => {})}
          >
            Share…
          </button>
        ) : null}
      </div>
    </section>
  );
}
