"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar, Button, Chip, cx, Field, Input } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, partyApi } from "@/lib/client/api";
import { VIBE_LABEL } from "@/lib/client/format";
import { parseInstagram, PARSE_MESSAGES } from "@/lib/instagram/parse";
import { VIBES, type Vibe } from "@/lib/db/types";
import type { MemberPublic, OwnReel } from "@/components/party/types";

interface Resolved {
  canonicalUrl: string;
  shortcode: string | null;
  kind: "reel" | "post" | "tv";
  resolved: boolean;
  embedUrl: string | null;
  duplicate: Duplicate | null;
}
interface Duplicate {
  reelId: string;
  mine: boolean;
  by: string | null;
  cosigned: boolean;
  message: string;
}

type Check = { kind: "empty" } | { kind: "checking" } | { kind: "bad"; message: string } | { kind: "ok"; r: Resolved };

/** Try the clipboard. Must be called from a tap so browsers allow it. Returns null if denied. */
export async function readClipboard(): Promise<string | null> {
  try {
    if (!navigator.clipboard?.readText) return null;
    const t = await navigator.clipboard.readText();
    return t?.trim() ? t : null;
  } catch {
    return null;
  }
}

export function AddSheet({
  slug,
  open,
  onClose,
  initialText,
  members,
  meId,
  nsfwEnabled,
  vaultLocked,
  onAdded,
}: {
  slug: string;
  open: boolean;
  onClose: () => void;
  initialText: string;
  members: MemberPublic[];
  meId: string;
  nsfwEnabled: boolean;
  vaultLocked: boolean;
  onAdded: (r: OwnReel | null) => void;
}) {
  const toast = useToast();
  const [text, setText] = useState(initialText);
  const [check, setCheck] = useState<Check>({ kind: "empty" });
  const [vibe, setVibe] = useState<Vibe | null>(null);
  const [note, setNote] = useState("");
  const [dedTo, setDedTo] = useState<string | null>(null);
  const [dedText, setDedText] = useState("");
  const [showExtras, setShowExtras] = useState(false);
  const [peek, setPeek] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const reqId = useRef(0);

  // Reset whenever the sheet opens with new text.
  useEffect(() => {
    if (!open) return;
    setText(initialText);
    setVibe(null);
    setNote("");
    setDedTo(null);
    setDedText("");
    setShowExtras(false);
    setPeek(false);
  }, [open, initialText]);

  const runCheck = useCallback(
    async (value: string) => {
      const id = ++reqId.current;
      if (!value.trim()) return setCheck({ kind: "empty" });
      // Instant local verdict first; the server only confirms and checks for duplicates.
      const local = parseInstagram(value);
      if (!local.ok) return setCheck({ kind: "bad", message: PARSE_MESSAGES[local.reason] });
      setCheck({ kind: "checking" });
      try {
        const r = await api<Resolved>(`${partyApi(slug)}/resolve`, { slug, body: { text: value } });
        if (id === reqId.current) setCheck({ kind: "ok", r });
      } catch (e) {
        if (id === reqId.current) setCheck({ kind: "bad", message: e instanceof ApiError ? e.message : "Couldn't check that link." });
      }
    },
    [slug],
  );

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => void runCheck(text), text === initialText ? 0 : 300);
    return () => clearTimeout(t);
  }, [text, open, initialText, runCheck]);

  const paste = async () => {
    const t = await readClipboard();
    if (t) setText(t);
    else {
      toast("Clipboard's locked. Long-press the box and paste.");
      input.current?.focus();
    }
  };

  const submit = async () => {
    setBusy(true);
    try {
      const res = await api<{ status: "created"; reel: OwnReel } | { status: "duplicate"; duplicate: Duplicate }>(`${partyApi(slug)}/reels`, {
        slug,
        body: {
          text,
          vibe,
          note: note || null,
          dedicatedTo: dedTo,
          dedicationText: dedTo ? null : dedText || null,
        },
      });
      if (res.status === "created") {
        toast(vaultLocked ? "Locked in. Nobody sees it till watch night." : "Added.");
        onAdded(res.reel);
        onClose();
      } else {
        setCheck((c) => (c.kind === "ok" ? { kind: "ok", r: { ...c.r, duplicate: res.duplicate } } : c));
      }
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Didn't go through. Try again.", "danger");
    } finally {
      setBusy(false);
    }
  };

  const cosign = async (d: Duplicate) => {
    setBusy(true);
    try {
      await api(`${partyApi(slug)}/reels/${d.reelId}/cosign`, { slug, body: {} });
      toast("+1'd. Great minds.");
      onAdded(null);
      onClose();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't +1 it.", "danger");
    } finally {
      setBusy(false);
    }
  };

  const others = members.filter((m) => m.id !== meId);
  const dup = check.kind === "ok" ? check.r.duplicate : null;
  const ready = check.kind === "ok" && !dup;

  return (
    <Sheet open={open} onClose={onClose} title="Drop a Reel">
      <div className="flex flex-col gap-5">
        <div className="flex gap-2">
          <Input
            ref={input}
            aria-label="Instagram link"
            placeholder="instagram.com/reel/…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="font-mono text-sm"
          />
          <Button onClick={paste} type="button">
            Paste
          </Button>
        </div>

        <Status check={check} onPeek={() => setPeek((p) => !p)} peek={peek} />

        {peek && check.kind === "ok" && check.r.embedUrl ? (
          <div className="mx-auto w-full max-w-[326px] overflow-hidden rounded-md border border-line bg-base">
            <iframe
              title="Your Reel"
              src={check.r.embedUrl}
              className="block h-[560px] w-full"
              loading="lazy"
              allow="encrypted-media; fullscreen; clipboard-write"
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        ) : null}

        {dup ? (
          <div className="border-y border-line py-4">
            <p className="text-ink">{dup.message}</p>
            {!dup.mine && !dup.cosigned ? (
              <Button tone="primary" className="mt-3" onClick={() => cosign(dup)} busy={busy}>
                +1 it instead
              </Button>
            ) : dup.cosigned ? (
              <p className="mt-1 text-sm text-muted">You already +1&apos;d it.</p>
            ) : null}
          </div>
        ) : null}

        {!dup ? (
          <>
            <div>
              <p className="mb-2 text-sm text-muted">Vibe</p>
              <div className="flex flex-wrap gap-1.5">
                {VIBES.filter((v) => v !== "risky" || nsfwEnabled).map((v) => (
                  <Chip key={v} active={vibe === v} onClick={() => setVibe(vibe === v ? null : v)}>
                    {VIBE_LABEL[v]}
                  </Chip>
                ))}
              </div>
            </div>

            {showExtras ? (
              <div className="flex flex-col gap-5">
                <Field label="Note" htmlFor="note" hint={`${note.length}/140 · Only shown when it plays.`}>
                  <Input id="note" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Wait for the last 3 seconds" />
                </Field>
                <div>
                  <p className="mb-2 text-sm text-muted">Dedicated to</p>
                  <div className="flex flex-wrap gap-1.5">
                    {others.map((m) => (
                      <Chip key={m.id} active={dedTo === m.id} onClick={() => setDedTo(dedTo === m.id ? null : m.id)}>
                        <span className="inline-flex items-center gap-1.5">
                          <Avatar emoji={m.emoji} color={m.color} size={20} />
                          {m.name}
                        </span>
                      </Chip>
                    ))}
                  </div>
                  {!dedTo ? (
                    <Input aria-label="Or someone else" className="mt-2 h-10 text-sm" maxLength={40} value={dedText} onChange={(e) => setDedText(e.target.value)} placeholder="Or someone else (Sarah's mom)" />
                  ) : null}
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setShowExtras(true)} className="self-start text-sm text-muted hover:text-ink">
                + Note or dedication
              </button>
            )}

            <Button tone="primary" size="lg" onClick={submit} busy={busy} disabled={!ready && check.kind !== "checking"}>
              Lock it in
            </Button>
          </>
        ) : null}
      </div>
    </Sheet>
  );
}

function Status({ check, onPeek, peek }: { check: Check; onPeek: () => void; peek: boolean }) {
  if (check.kind === "empty") return <p className="text-sm text-faint">Instagram → Share → Copy link, then tap Paste.</p>;
  if (check.kind === "checking") return <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">Checking…</p>;
  if (check.kind === "bad") return <p className="text-sm text-danger">{check.message}</p>;
  const r = check.r;
  return (
    <div className="flex items-center justify-between gap-3 border-y border-line py-2.5">
      <p className="min-w-0 truncate font-mono text-xs">
        <span className="text-accent">●</span>{" "}
        <span className="uppercase tracking-[0.14em] text-muted">{r.kind === "reel" ? "Reel" : "Post"}</span>{" "}
        <span className="text-ink">{r.shortcode ?? "share link"}</span>
        {!r.resolved ? <span className="text-faint"> · we&apos;ll finish checking it later</span> : null}
      </p>
      {r.embedUrl ? (
        <button onClick={onPeek} className={cx("shrink-0 text-sm transition-colors duration-150", peek ? "text-ink" : "text-muted hover:text-ink")}>
          {peek ? "Hide" : "Preview"}
        </button>
      ) : null}
    </div>
  );
}
