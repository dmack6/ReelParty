"use client";

import { useEffect, useState } from "react";
import { Avatar, Button, cx, Eyebrow, Input } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { copyText, useToast } from "@/components/ui/toast";
import { api, ApiError, partyApi } from "@/lib/client/api";
import { pad2 } from "@/lib/client/format";
import type { MemberPublic } from "@/components/party/types";

type Tab = "you" | "install";

export function YouSheet({ slug, open, onClose, me, initialTab = "you" }: { slug: string; open: boolean; onClose: () => void; me: MemberPublic | null; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  return (
    <Sheet open={open} onClose={onClose} title={tab === "you" ? "You" : "Faster drops"}>
      <div className="mb-5 flex gap-6 border-b border-line text-sm" role="tablist">
        {(["you", "install"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cx("-mb-px border-b pb-2 transition-colors duration-150", tab === t ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink")}
          >
            {t === "you" ? "You" : "Install & share"}
          </button>
        ))}
      </div>
      {tab === "you" ? <YouTab slug={slug} me={me} /> : <InstallTab slug={slug} />}
    </Sheet>
  );
}

function YouTab({ slug, me }: { slug: string; me: MemberPublic | null }) {
  const toast = useToast();
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [code, setCode] = useState<{ code: string; until: number } | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!code) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [code]);

  if (!me) return <p className="text-muted">You&apos;re hosting without playing. Join as a player to get a profile.</p>;

  const savePin = async (value: string | null) => {
    setBusy("pin");
    try {
      await api(`${partyApi(slug)}/me/pin`, { slug, method: "PUT", body: { pin: value } });
      toast(value ? "PIN set. Don't forget it." : "PIN removed.");
      setPin("");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't save the PIN.", "danger");
    } finally {
      setBusy(null);
    }
  };

  const makeCode = async () => {
    setBusy("code");
    try {
      const r = await api<{ code: string; expiresInSeconds: number }>(`${partyApi(slug)}/recover/code`, { slug, method: "PUT", body: {} });
      setCode({ code: r.code, until: Date.now() + r.expiresInSeconds * 1000 });
      setNow(Date.now());
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't make a code.", "danger");
    } finally {
      setBusy(null);
    }
  };

  const left = code ? Math.max(0, Math.round((code.until - now) / 1000)) : 0;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center gap-3">
        <Avatar emoji={me.emoji} color={me.color} size={44} />
        <span className="font-display text-3xl">{me.name}</span>
      </div>

      <section>
        <Eyebrow>Link another device</Eyebrow>
        <p className="mt-3 text-sm text-muted">New phone, laptop, or the home-screen app. On that device: open the party link → I&apos;ve already joined → I have my other phone.</p>
        {code && left > 0 ? (
          <div className="mt-4 flex items-baseline justify-between border-y border-line py-4">
            <span className="font-mono text-4xl tracking-[0.3em] text-ink">{code.code}</span>
            <span className="font-mono text-sm text-muted tabular">
              {Math.floor(left / 60)}:{pad2(left % 60)}
            </span>
          </div>
        ) : (
          <Button className="mt-4" onClick={makeCode} busy={busy === "code"}>
            Get a code
          </Button>
        )}
      </section>

      <section>
        <Eyebrow>Personal PIN</Eyebrow>
        <p className="mt-3 text-sm text-muted">Gets you back in as you if this browser forgets you. 4 digits.</p>
        <div className="mt-4 flex gap-2">
          <Input aria-label="New PIN" inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="max-w-32 font-mono tracking-[0.4em]" />
          <Button onClick={() => savePin(pin)} disabled={pin.length !== 4} busy={busy === "pin"}>
            Set PIN
          </Button>
          <Button tone="ghost" onClick={() => savePin(null)}>
            Remove
          </Button>
        </div>
      </section>
    </div>
  );
}

function InstallTab({ slug }: { slug: string }) {
  const toast = useToast();
  const [base, setBase] = useState("");
  useEffect(() => setBase(`${window.location.origin}/p/${slug}?add=`), [slug]);

  return (
    <div className="flex flex-col gap-8">
      <section>
        <Eyebrow>iPhone: share straight from Instagram</Eyebrow>
        <p className="mt-3 text-sm text-muted">One-time setup, about a minute. After that: Reel → Share → ReelParty.</p>
        <ol className="mt-4">
          <Step n={1}>
            Open <b className="font-medium text-ink">Shortcuts</b>, tap <b className="font-medium text-ink">+</b>, rename it <b className="font-medium text-ink">ReelParty</b>. Tap the info button and turn on <b className="font-medium text-ink">Show in Share Sheet</b>. Set it to receive <b className="font-medium text-ink">URLs</b> and <b className="font-medium text-ink">Text</b>.
          </Step>
          <Step n={2}>
            Add a <b className="font-medium text-ink">URL Encode</b> action. Its input should be <b className="font-medium text-ink">Shortcut Input</b>.
          </Step>
          <Step n={3}>
            Add an <b className="font-medium text-ink">Open URLs</b> action. Paste the link below, then insert <b className="font-medium text-ink">URL Encoded Text</b> right after it.
          </Step>
          <Step n={4}>
            In Instagram, tap Share on a Reel, scroll the row of apps, and pick <b className="font-medium text-ink">ReelParty</b>. Safari opens with it ready to lock in.
          </Step>
        </ol>
        <div className="mt-2 flex items-center gap-2 border-y border-line py-3">
          <code className="min-w-0 flex-1 truncate font-mono text-xs text-ink">{base}</code>
          <Button onClick={async () => toast((await copyText(base)) ? "Copied. Paste it into Open URLs." : "Couldn't copy.")}>Copy</Button>
        </div>
        <p className="mt-3 text-xs text-faint">The shortcut opens Safari. If you also added ReelParty to your Home Screen, that app has its own memory: link it once with a code from the You tab.</p>
      </section>

      <section>
        <Eyebrow>Android</Eyebrow>
        <p className="mt-3 text-sm text-muted">
          Chrome menu → <b className="font-medium text-ink">Add to Home screen</b> (or <b className="font-medium text-ink">Install app</b>). Then in Instagram: Share → ReelParty. That&apos;s it.
        </p>
      </section>

      <section>
        <Eyebrow>iPhone home screen icon</Eyebrow>
        <p className="mt-3 text-sm text-muted">
          In Safari: Share → <b className="font-medium text-ink">Add to Home Screen</b>. It opens straight into this party. First launch, link it with a code from the You tab, since iOS keeps home-screen apps separate from Safari.
        </p>
      </section>
    </div>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-4 border-b border-line py-3 text-sm text-muted">
      <span className="w-4 shrink-0 font-mono text-accent">{n}</span>
      <span>{children}</span>
    </li>
  );
}
