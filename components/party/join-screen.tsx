"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar, Button, cx, Eyebrow, Field, Input } from "@/components/ui/primitives";
import { IdentityPicker, randomIdentity, type Identity } from "@/components/ui/identity-picker";
import { api, ApiError, partyApi } from "@/lib/client/api";
import type { MemberPublic, SessionResponse, Shell } from "@/components/party/types";

type Mode = "join" | "recover";

export function JoinScreen({
  slug,
  shell,
  onJoined,
  onCancel,
}: {
  slug: string;
  shell: Shell;
  onJoined: (r: SessionResponse) => void;
  onCancel?: () => void;
}) {
  const [mode, setMode] = useState<Mode>("join");
  const [roomPin, setRoomPin] = useState("");

  return (
    <main className="mx-auto min-h-dvh max-w-xl px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-16">
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">You&apos;re invited</p>
      <h1 className="mt-2 font-display text-6xl leading-[0.95]">
        {shell.party.emoji} {shell.party.name}
      </h1>
      <p className="mt-4 max-w-sm text-muted">
        Drop Reels into the vault. Nobody sees anyone else&apos;s until watch night.
      </p>

      <div className="mt-8 flex gap-6 border-b border-line text-sm" role="tablist">
        {(["join", "recover"] as const).map((m) => (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={cx("-mb-px border-b pb-2 transition-colors duration-150", mode === m ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink")}
          >
            {m === "join" ? "I'm new" : "I've already joined"}
          </button>
        ))}
      </div>

      {shell.pinRequired ? (
        <div className="mt-6">
          <Field label="Room PIN" htmlFor="room-pin" hint="Whoever sent the link has it.">
            <Input
              id="room-pin"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              value={roomPin}
              onChange={(e) => setRoomPin(e.target.value.replace(/\D/g, ""))}
              className="max-w-32 font-mono tracking-[0.4em]"
            />
          </Field>
        </div>
      ) : null}

      <div className="mt-8">
        {mode === "join" ? (
          <JoinForm slug={slug} roomPin={roomPin} onJoined={onJoined} onWrongTab={() => setMode("recover")} />
        ) : (
          <Recover slug={slug} shell={shell} roomPin={roomPin} onJoined={onJoined} />
        )}
      </div>

      {onCancel ? (
        <button onClick={onCancel} className="mt-10 text-sm text-muted hover:text-ink">
          ← Back to the vault
        </button>
      ) : null}
    </main>
  );
}

function JoinForm({ slug, roomPin, onJoined, onWrongTab }: { slug: string; roomPin: string; onJoined: (r: SessionResponse) => void; onWrongTab: () => void }) {
  const [me, setMe] = useState<Identity>(randomIdentity);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ text: string; taken?: boolean } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!me.name.trim()) return setErr({ text: "You need a name." });
    if (pin && !/^\d{4}$/.test(pin)) return setErr({ text: "Personal PIN is 4 digits." });
    setBusy(true);
    setErr(null);
    try {
      const res = await api<SessionResponse>(`${partyApi(slug)}/join`, {
        slug,
        body: { displayName: me.name, emoji: me.emoji, color: me.color, roomPin: roomPin || null, recoveryPin: pin || null },
      });
      onJoined(res);
    } catch (e2) {
      if (e2 instanceof ApiError && e2.code === "already_member") return onJoined({ token: "" } as SessionResponse); // cookie already valid: just reload
      setErr({ text: e2 instanceof ApiError ? e2.message : "Couldn't join. Try again.", taken: e2 instanceof ApiError && e2.code === "name_taken" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-8">
      <IdentityPicker value={me} onChange={setMe} />
      <Field label="Personal PIN (optional)" htmlFor="my-pin" hint="4 digits. If you switch phones or clear your browser, this gets you back in as you.">
        <Input id="my-pin" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="max-w-32 font-mono tracking-[0.4em]" />
      </Field>
      {err ? (
        <p className="text-sm text-danger">
          {err.text}{" "}
          {err.taken ? (
            <button type="button" className="text-ink underline underline-offset-4" onClick={onWrongTab}>
              That&apos;s me
            </button>
          ) : null}
        </p>
      ) : null}
      <Button type="submit" tone="primary" size="lg" busy={busy}>
        I&apos;m in
      </Button>
    </form>
  );
}

type RecoverStep = { kind: "menu" } | { kind: "code" } | { kind: "pick" } | { kind: "who"; member: MemberPublic } | { kind: "waiting"; member: MemberPublic; secret: string };

function Recover({ slug, shell, roomPin, onJoined }: { slug: string; shell: Shell; roomPin: string; onJoined: (r: SessionResponse) => void }) {
  const [step, setStep] = useState<RecoverStep>({ kind: "menu" });
  const [members, setMembers] = useState<MemberPublic[] | null>(shell.members);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const loadMembers = () =>
    run(async () => {
      if (!members) {
        const r = await api<{ members: MemberPublic[] }>(`${partyApi(slug)}/members`, { body: { roomPin: roomPin || null } });
        setMembers(r.members);
      }
      setStep({ kind: "pick" });
    });

  if (step.kind === "menu") {
    return (
      <div>
        <Option title="I have my other phone" body="Open the party there, go to You → Link a device, and type the code here." onClick={() => setStep({ kind: "code" })} />
        <Option title="Pick my name" body="Use your personal PIN, or ask the host to let you back in." onClick={loadMembers} />
        {busy ? <p className="mt-4 font-mono text-xs text-muted">Loading names…</p> : null}
        {err ? <p className="mt-4 text-sm text-danger">{err}</p> : null}
      </div>
    );
  }

  if (step.kind === "code") return <CodeEntry slug={slug} onJoined={onJoined} onBack={() => setStep({ kind: "menu" })} />;

  if (step.kind === "pick") {
    return (
      <div>
        <Eyebrow right={<button className="text-sm text-muted hover:text-ink" onClick={() => setStep({ kind: "menu" })}>Back</button>}>Who are you?</Eyebrow>
        <ul>
          {(members ?? []).map((m) => (
            <li key={m.id} className="border-b border-line">
              <button onClick={() => setStep({ kind: "who", member: m })} className="flex w-full items-center gap-3 py-3 text-left transition-colors duration-150 hover:text-accent">
                <Avatar emoji={m.emoji} color={m.color} />
                <span>{m.name}</span>
              </button>
            </li>
          ))}
        </ul>
        {members && !members.length ? <p className="mt-4 text-muted">Nobody&apos;s joined yet. Use &ldquo;I&apos;m new&rdquo;.</p> : null}
      </div>
    );
  }

  if (step.kind === "who") return <WhoStep slug={slug} member={step.member} roomPin={roomPin} onJoined={onJoined} onBack={() => setStep({ kind: "pick" })} onWaiting={(secret) => setStep({ kind: "waiting", member: step.member, secret })} />;

  return <Waiting slug={slug} member={step.member} secret={step.secret} onJoined={onJoined} onBack={() => setStep({ kind: "menu" })} />;
}

function Option({ title, body, onClick }: { title: string; body: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="group block w-full border-b border-line py-4 text-left">
      <span className="block text-ink transition-colors duration-150 group-hover:text-accent">{title} →</span>
      <span className="mt-1 block text-sm text-muted">{body}</span>
    </button>
  );
}

function CodeEntry({ slug, onJoined, onBack }: { slug: string; onJoined: (r: SessionResponse) => void; onBack: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      onJoined(await api<SessionResponse>(`${partyApi(slug)}/recover/code`, { body: { code } }));
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : "That code didn't work.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="6-character code" htmlFor="link-code">
        <Input
          id="link-code"
          data-autofocus
          autoCapitalize="characters"
          autoComplete="one-time-code"
          maxLength={7}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
          className="h-14 font-mono text-2xl tracking-[0.4em]"
        />
      </Field>
      {err ? <p className="text-sm text-danger">{err}</p> : null}
      <div className="flex gap-2">
        <Button type="button" tone="ghost" onClick={onBack}>Back</Button>
        <Button type="submit" tone="primary" className="flex-1" busy={busy} disabled={code.length !== 6}>Link this phone</Button>
      </div>
    </form>
  );
}

function WhoStep({ slug, member, roomPin, onJoined, onBack, onWaiting }: { slug: string; member: MemberPublic; roomPin: string; onJoined: (r: SessionResponse) => void; onBack: () => void; onWaiting: (secret: string) => void }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState<"pin" | "ask" | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const withPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("pin");
    setErr(null);
    try {
      onJoined(await api<SessionResponse>(`${partyApi(slug)}/recover/pin`, { body: { memberId: member.id, pin, roomPin: roomPin || null } }));
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : "That didn't work.");
    } finally {
      setBusy(null);
    }
  };
  const ask = async () => {
    setBusy("ask");
    setErr(null);
    try {
      const r = await api<{ secret: string }>(`${partyApi(slug)}/recover/claim`, { body: { memberId: member.id, roomPin: roomPin || null } });
      onWaiting(r.secret);
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : "Couldn't reach the host.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <div className="flex items-center gap-3 border-b border-line pb-4">
        <Avatar emoji={member.emoji} color={member.color} size={40} />
        <span className="font-display text-3xl">{member.name}</span>
      </div>
      <form onSubmit={withPin} className="mt-6 flex items-end gap-2">
        <Field label="Your personal PIN" htmlFor="rec-pin">
          <Input id="rec-pin" data-autofocus inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="max-w-32 font-mono tracking-[0.4em]" />
        </Field>
        <Button type="submit" tone="primary" busy={busy === "pin"} disabled={pin.length !== 4}>
          That&apos;s me
        </Button>
      </form>
      <div className="mt-8 border-t border-line pt-4">
        <p className="text-sm text-muted">No PIN? The host can vouch for you.</p>
        <Button className="mt-3" onClick={ask} busy={busy === "ask"}>
          Ask the host
        </Button>
      </div>
      {err ? <p className="mt-4 text-sm text-danger">{err}</p> : null}
      <button onClick={onBack} className="mt-8 text-sm text-muted hover:text-ink">← Not me</button>
    </div>
  );
}

function Waiting({ slug, member, secret, onJoined, onBack }: { slug: string; member: MemberPublic; secret: string; onJoined: (r: SessionResponse) => void; onBack: () => void }) {
  const [status, setStatus] = useState<"pending" | "denied" | "gone">("pending");
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      if (stop) return;
      try {
        const r = await api<{ status: string } & Partial<SessionResponse>>(`${partyApi(slug)}/recover/claim?secret=${encodeURIComponent(secret)}`);
        if (r.status === "approved" && r.token && r.member) return onJoined({ member: r.member, token: r.token });
        if (r.status === "denied") return setStatus("denied");
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return setStatus("gone");
      }
      if (!stop) setTimeout(tick, 4000);
    };
    const t = setTimeout(tick, 2000);
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [slug, secret, onJoined]);

  return (
    <div>
      <h2 className="font-display text-4xl leading-none">{status === "pending" ? "Waiting on the host" : status === "denied" ? "Host said no" : "Request expired"}</h2>
      <p className="mt-3 text-muted">
        {status === "pending"
          ? `They'll see "${member.name} wants back in". Keep this page open; it'll let you in the second they approve.`
          : status === "denied"
            ? "Sort it out with them, then try again."
            : "Ask again."}
      </p>
      {status === "pending" ? <p className="mt-6 font-mono text-xs uppercase tracking-[0.14em] text-accent">● Listening</p> : null}
      <button onClick={onBack} className="mt-8 text-sm text-muted hover:text-ink">← Start over</button>
    </div>
  );
}
