"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Avatar, Button, buttonClass, Eyebrow, Input } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { copyText, useToast } from "@/components/ui/toast";
import { api, ApiError, partyApi } from "@/lib/client/api";
import { getParty } from "@/lib/client/store";
import { timeAgo } from "@/lib/client/format";

interface Claim {
  id: string;
  memberId: string;
  name: string;
  emoji: string;
  color: string;
  requestedAt: string;
}

/** Host-only drawer: links and "let me back in" requests. Shows no Reel content. */
export function HostSheet({ slug, open, onClose, onPendingCount }: { slug: string; open: boolean; onClose: () => void; onPendingCount: (n: number) => void }) {
  const toast = useToast();
  const [claims, setClaims] = useState<Claim[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [hostToken, setHostToken] = useState<string | undefined>();

  useEffect(() => {
    setOrigin(window.location.origin);
    setHostToken(getParty(slug)?.hostToken);
  }, [slug]);

  const load = useCallback(async () => {
    try {
      const r = await api<{ claims: Claim[] }>(`${partyApi(slug)}/admin/claims`, { slug });
      setClaims(r.claims);
      onPendingCount(r.claims.length);
    } catch {
      /* not fatal */
    }
  }, [slug, onPendingCount]);

  useEffect(() => {
    void load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  const decide = async (c: Claim, approve: boolean) => {
    setBusy(c.id);
    try {
      await api(`${partyApi(slug)}/admin/claims`, { slug, body: { claimId: c.id, approve } });
      toast(approve ? `${c.name} is back in.` : "Denied.");
      await load();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Didn't work.", "danger");
    } finally {
      setBusy(null);
    }
  };

  const [tvCode, setTvCode] = useState("");
  const pairTv = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("tv");
    try {
      await api(`${partyApi(slug)}/screen`, { slug, body: { code: tvCode } });
      toast("TV paired.");
      setTvCode("");
    } catch (e2) {
      toast(e2 instanceof ApiError ? e2.message : "Couldn't pair.", "danger");
    } finally {
      setBusy(null);
    }
  };

  const invite = `${origin}/p/${slug}`;
  const hostLink = hostToken ? `${invite}?host=${hostToken}` : null;

  return (
    <Sheet open={open} onClose={onClose} title="Host">
      <div className="flex flex-col gap-8">
        <section>
          <Eyebrow>Watch night</Eyebrow>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href={`/p/${slug}/watch`} className={buttonClass("primary")}>TV mode</Link>
            <Link href={`/p/${slug}/remote`} className={buttonClass("secondary")}>Remote</Link>
            <Link href={`/p/${slug}/admin`} className={buttonClass("ghost")}>Admin</Link>
          </div>
          <form onSubmit={pairTv} className="mt-3 flex gap-2">
            <Input aria-label="Code on the TV" placeholder="Code on the TV" maxLength={7} value={tvCode} onChange={(e) => setTvCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} className="max-w-40 font-mono tracking-[0.3em]" />
            <Button type="submit" busy={busy === "tv"} disabled={tvCode.length !== 6}>Pair a TV</Button>
          </form>
        </section>

        <section>
          <Eyebrow>Want back in</Eyebrow>
          {claims.length ? (
            <ul>
              {claims.map((c) => (
                <li key={c.id} className="flex items-center gap-3 border-b border-line py-3">
                  <Avatar emoji={c.emoji} color={c.color} />
                  <span className="flex-1">
                    {c.name}
                    <span className="ml-2 font-mono text-xs text-faint">{timeAgo(c.requestedAt)}</span>
                  </span>
                  <Button tone="ghost" onClick={() => decide(c, false)} disabled={busy === c.id}>
                    No
                  </Button>
                  <Button tone="primary" onClick={() => decide(c, true)} busy={busy === c.id}>
                    Let in
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">Nobody&apos;s locked out. Only approve people you&apos;re sure about: they get that person&apos;s drops.</p>
          )}
        </section>

        <section>
          <Eyebrow>Links</Eyebrow>
          <div className="mt-3 flex flex-col gap-2">
            <Button onClick={async () => toast((await copyText(invite)) ? "Invite link copied." : "Couldn't copy.")}>Copy invite link</Button>
            {hostLink ? (
              <Button onClick={async () => toast((await copyText(hostLink)) ? "Host link copied. Keep it private." : "Couldn't copy.")}>Copy host link</Button>
            ) : (
              <p className="text-sm text-muted">This browser doesn&apos;t have the host link saved. Open it here once to keep it.</p>
            )}
          </div>
        </section>

        <p className="text-sm text-faint">
          You&apos;re playing too, so the host view hides everyone&apos;s Reels from you as well.
        </p>
      </div>
    </Sheet>
  );
}
