"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Chip, Eyebrow, Field, Input, Toggle } from "@/components/ui/primitives";
import { IdentityPicker, randomIdentity, type Identity } from "@/components/ui/identity-picker";
import { copyText, useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/client/api";
import { rememberParty } from "@/lib/client/store";

const COVER = ["🎬", "🍿", "📼", "🏔️", "🏖️", "🎄", "🪩", "🛋️", "🍕", "🎂"];

interface Created {
  slug: string;
  inviteUrl: string;
  hostUrl: string;
  hostToken: string;
  memberToken: string | null;
}

export default function CreatePage() {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("🎬");
  const [meetup, setMeetup] = useState("");
  const [playing, setPlaying] = useState(true);
  const [me, setMe] = useState<Identity>(randomIdentity);
  const [more, setMore] = useState(false);
  const [pin, setPin] = useState("");
  const [vaultMode, setVaultMode] = useState(true);
  const [nsfw, setNsfw] = useState(false);
  const [maxPer, setMaxPer] = useState("");
  const [maxDay, setMaxDay] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!name.trim()) return setErr("Name the party.");
    if (playing && !me.name.trim()) return setErr("Add your name, or switch off “I'm playing too”.");
    if (pin && !/^\d{4}$/.test(pin)) return setErr("Room PIN is 4 digits.");
    setBusy(true);
    try {
      const res = await api<Created>("/api/parties", {
        body: {
          name,
          emoji,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          meetupAt: meetup ? new Date(meetup).toISOString() : null,
          pin: pin || null,
          vaultMode,
          nsfwEnabled: nsfw,
          maxPerMember: maxPer ? Number(maxPer) : null,
          maxPerDay: maxDay ? Number(maxDay) : null,
          host: playing ? { displayName: me.name, emoji: me.emoji, color: me.color } : null,
        },
      });
      rememberParty({ slug: res.slug, name: name.trim(), emoji, hostToken: res.hostToken, memberToken: res.memberToken ?? undefined });
      setCreated(res);
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : "Couldn't create it. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    return (
      <main className="mx-auto min-h-dvh max-w-xl px-6 pt-[max(3rem,env(safe-area-inset-top))] pb-12">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-accent">Party's on</p>
        <h1 className="mt-2 font-display text-6xl leading-[0.95]">
          {emoji} {name.trim()}
        </h1>

        <section className="mt-10">
          <Eyebrow>Send this to the group chat</Eyebrow>
          <p className="mt-3 break-all font-mono text-sm text-ink">{created.inviteUrl}</p>
          <Button
            tone="primary"
            className="mt-3 w-full"
            onClick={async () => toast((await copyText(created.inviteUrl)) ? "Invite link copied." : "Couldn't copy. Long-press the link.")}
          >
            Copy invite link
          </Button>
        </section>

        <section className="mt-10">
          <Eyebrow>Your host link</Eyebrow>
          <p className="mt-3 text-sm text-muted">
            Keep this one to yourself. It&apos;s how you get host controls back on another device. Lose it and you lose the controls.
          </p>
          <Button
            className="mt-3 w-full"
            onClick={async () => toast((await copyText(created.hostUrl)) ? "Host link copied. Put it somewhere safe." : "Couldn't copy.")}
          >
            Copy host link
          </Button>
        </section>

        <Button tone="secondary" size="lg" className="mt-12 w-full" onClick={() => router.push(`/p/${created.slug}`)}>
          Open the vault
        </Button>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-dvh max-w-xl px-6 pt-[max(2rem,env(safe-area-inset-top))] pb-16">
      <Link href="/" className="text-sm text-muted hover:text-ink">
        ← ReelParty
      </Link>
      <h1 className="mt-6 font-display text-6xl leading-none">New party</h1>

      <form onSubmit={submit} className="mt-10 flex flex-col gap-8">
        <Field label="Party name" htmlFor="party-name">
          <Input id="party-name" autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Cabin trip" />
        </Field>

        <Field label="Cover">
          <div className="flex flex-wrap gap-1">
            {COVER.map((c) => (
              <Chip key={c} active={emoji === c} onClick={() => setEmoji(c)}>
                <span className="text-lg">{c}</span>
              </Chip>
            ))}
          </div>
        </Field>

        <Field label="Watch night" htmlFor="meetup" hint="Optional. Drives the countdown and the calendar invite.">
          <Input id="meetup" type="datetime-local" value={meetup} onChange={(e) => setMeetup(e.target.value)} className="font-mono" />
        </Field>

        <div>
          <Toggle checked={playing} onChange={setPlaying} label="I'm playing too" hint="You'll drop Reels like everyone else. You won't see theirs early either." />
          {playing ? (
            <div className="pt-5">
              <IdentityPicker value={me} onChange={setMe} />
            </div>
          ) : null}
        </div>

        <div>
          <button type="button" onClick={() => setMore((m) => !m)} className="text-sm text-muted hover:text-ink" aria-expanded={more}>
            {more ? "Fewer options" : "More options"}
          </button>
          {more ? (
            <div className="mt-3 flex flex-col">
              <Toggle
                checked={vaultMode}
                onChange={setVaultMode}
                label="Vault mode"
                hint="Everyone's drops stay hidden until watch night. Turn off and it's an open playlist."
              />
              <Toggle checked={nsfw} onChange={setNsfw} label="Allow Risky tag" hint="Adds a Risky vibe you can hide on the TV." />
              <div className="grid grid-cols-3 gap-3 border-b border-line py-4">
                <Field label="Room PIN" htmlFor="pin">
                  <Input id="pin" inputMode="numeric" maxLength={4} placeholder="none" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="font-mono" />
                </Field>
                <Field label="Max each" htmlFor="maxper">
                  <Input id="maxper" inputMode="numeric" maxLength={3} placeholder="∞" value={maxPer} onChange={(e) => setMaxPer(e.target.value.replace(/\D/g, ""))} className="font-mono" />
                </Field>
                <Field label="Max a day" htmlFor="maxday">
                  <Input id="maxday" inputMode="numeric" maxLength={2} placeholder="∞" value={maxDay} onChange={(e) => setMaxDay(e.target.value.replace(/\D/g, ""))} className="font-mono" />
                </Field>
              </div>
            </div>
          ) : null}
        </div>

        {err ? <p className="text-sm text-danger">{err}</p> : null}
        <Button type="submit" tone="primary" size="lg" busy={busy}>
          Start it
        </Button>
      </form>
    </main>
  );
}
