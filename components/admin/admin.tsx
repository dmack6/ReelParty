"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Avatar, Button, buttonClass, Eyebrow, Field, Input, Toggle } from "@/components/ui/primitives";
import { copyText, useToast } from "@/components/ui/toast";
import { api, ApiError, partyApi } from "@/lib/client/api";
import { rememberParty } from "@/lib/client/store";
import { timeAgo } from "@/lib/client/format";

interface Settings {
  name: string;
  emoji: string;
  timezone: string;
  nsfwEnabled: boolean;
  hasRoomPin: boolean;
  season: { number: number; status: string; meetupAt: string | null; vaultMode: boolean; maxPerMember: number | null; maxPerDay: number | null };
}
interface Health {
  total: number;
  remaining: number;
  counts: { ok: number; broken: number; private: number; unresolved: number; unknown: number };
}
interface AdminMember {
  id: string;
  name: string;
  emoji: string;
  color: string;
  isHost: boolean;
  drops: number;
  devices: number;
  hasPin: boolean;
  lastSeenAt: string | null;
}

/** datetime-local wants local wall time without a zone. */
const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const off = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
};

export function Admin({ slug }: { slug: string }) {
  const toast = useToast();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [denied, setDenied] = useState(false);

  const load = useCallback(async () => {
    try {
      setSettings(await api<Settings>(`${partyApi(slug)}/admin/settings`, { slug }));
    } catch (e) {
      if (e instanceof ApiError && (e.status === 403 || e.status === 401)) setDenied(true);
      else toast(e instanceof ApiError ? e.message : "Couldn't load admin.", "danger");
    }
  }, [slug, toast]);
  useEffect(() => void load(), [load]);

  if (denied) {
    return (
      <Shell slug={slug}>
        <h1 className="font-display text-5xl leading-none">Host only</h1>
        <p className="mt-4 text-muted">Open your host link on this device first.</p>
      </Shell>
    );
  }
  if (!settings) return <Shell slug={slug}><div className="h-14 w-2/3 rounded-sm bg-surface" /></Shell>;

  return (
    <Shell slug={slug}>
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">Admin · Season {settings.season.number} · {settings.season.status}</p>
      <h1 className="mt-2 font-display text-6xl leading-[0.95]">
        {settings.emoji} {settings.name}
      </h1>

      <WatchNight slug={slug} />
      <HealthCheck slug={slug} />
      <SettingsForm slug={slug} s={settings} onSaved={load} />
      <People slug={slug} />
      <Backup slug={slug} />
      <SeasonControls slug={slug} s={settings} onDone={load} />
      <HostLink slug={slug} />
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

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-12">
      <Eyebrow>{title}</Eyebrow>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function WatchNight({ slug }: { slug: string }) {
  const toast = useToast();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const pair = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`${partyApi(slug)}/screen`, { slug, body: { code } });
      toast("TV paired.");
      setCode("");
    } catch (e2) {
      toast(e2 instanceof ApiError ? e2.message : "Couldn't pair.", "danger");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Watch night">
      <div className="flex flex-wrap gap-2">
        <Link href={`/p/${slug}/watch`} className={buttonClass("primary")}>TV mode</Link>
        <Link href={`/p/${slug}/remote`} className={buttonClass("secondary")}>Remote</Link>
        <Link href={`/p/${slug}/recap`} className={buttonClass("ghost")}>Recap</Link>
      </div>
      <p className="mt-4 text-sm text-muted">
        On the laptop that&apos;s plugged into the TV, open TV mode. If it isn&apos;t signed in as host, it shows a code: type it here.
      </p>
      <form onSubmit={pair} className="mt-3 flex gap-2">
        <Input aria-label="TV code" placeholder="TV code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} className="max-w-40 font-mono tracking-[0.3em]" />
        <Button type="submit" busy={busy} disabled={code.length !== 6}>Pair a TV</Button>
      </form>
    </Section>
  );
}

function HealthCheck({ slug }: { slug: string }) {
  const toast = useToast();
  const [h, setH] = useState<Health | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    api<Health>(`${partyApi(slug)}/admin/health-check`, { slug }).then(setH).catch(() => {});
  }, [slug]);

  const run = async () => {
    setRunning(true);
    try {
      let last: Health & { checked: number };
      do {
        last = await api<Health & { checked: number }>(`${partyApi(slug)}/admin/health-check`, { slug, body: {} });
        setH(last);
      } while (last.remaining > 0 && last.checked > 0);
      const bad = last.counts.broken + last.counts.private;
      toast(bad ? `${bad} broken. Their owners will see a "swap it" note.` : "Every link checks out.");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Check stopped. Run it again to continue.", "danger");
    } finally {
      setRunning(false);
    }
  };

  const bad = h ? h.counts.broken + h.counts.private : 0;
  return (
    <Section title="Link health">
      <p className="text-sm text-muted">
        Creators delete Reels. Run this the day before so nobody&apos;s drop is a dud on the night. You only see counts; owners get told which of theirs died.
      </p>
      {h ? (
        <div className="mt-4 grid grid-cols-3 border-y border-line font-mono">
          <Cell label="Fine" value={h.counts.ok} />
          <Cell label="Broken" value={bad} tone={bad ? "danger" : undefined} />
          <Cell label="Unchecked" value={h.remaining} />
        </div>
      ) : null}
      <Button className="mt-4" onClick={run} busy={running} disabled={!h?.total}>
        {running && h ? `Checking… ${h.total - h.remaining}/${h.total}` : "Run health check"}
      </Button>
    </Section>
  );
}

function Cell({ label, value, tone }: { label: string; value: number; tone?: "danger" }) {
  return (
    <div className="border-l border-line py-3 pl-4 first:border-l-0 first:pl-0">
      <p className={tone === "danger" ? "text-2xl text-danger tabular" : "text-2xl text-ink tabular"}>{value}</p>
      <p className="mt-1 text-[11px] uppercase tracking-[0.14em] text-muted">{label}</p>
    </div>
  );
}

function SettingsForm({ slug, s, onSaved }: { slug: string; s: Settings; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(s.name);
  const [meetup, setMeetup] = useState(toLocalInput(s.season.meetupAt));
  const [maxPer, setMaxPer] = useState(s.season.maxPerMember ? String(s.season.maxPerMember) : "");
  const [maxDay, setMaxDay] = useState(s.season.maxPerDay ? String(s.season.maxPerDay) : "");
  const [vault, setVault] = useState(s.season.vaultMode);
  const [risky, setRisky] = useState(s.nsfwEnabled);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async (extra: Record<string, unknown> = {}) => {
    setBusy(true);
    try {
      await api(`${partyApi(slug)}/admin/settings`, {
        slug,
        method: "PATCH",
        body: {
          name,
          meetupAt: meetup ? new Date(meetup).toISOString() : null,
          maxPerMember: maxPer ? Number(maxPer) : null,
          maxPerDay: maxDay ? Number(maxDay) : null,
          vaultMode: vault,
          nsfwEnabled: risky,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          ...extra,
        },
      });
      rememberParty({ slug, name });
      toast("Saved.");
      setPin("");
      onSaved();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't save.", "danger");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Settings">
      <div className="flex flex-col gap-5">
        <Field label="Party name" htmlFor="a-name">
          <Input id="a-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Watch night" htmlFor="a-meet">
          <Input id="a-meet" type="datetime-local" value={meetup} onChange={(e) => setMeetup(e.target.value)} className="font-mono" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Max each" htmlFor="a-max">
            <Input id="a-max" inputMode="numeric" placeholder="∞" value={maxPer} onChange={(e) => setMaxPer(e.target.value.replace(/\D/g, ""))} className="font-mono" />
          </Field>
          <Field label="Max a day" htmlFor="a-day">
            <Input id="a-day" inputMode="numeric" placeholder="∞" value={maxDay} onChange={(e) => setMaxDay(e.target.value.replace(/\D/g, ""))} className="font-mono" />
          </Field>
        </div>
        <div>
          <Toggle checked={vault} onChange={setVault} label="Vault mode" hint="Off = everyone sees every drop now. Can't be un-seen." />
          <Toggle checked={risky} onChange={setRisky} label="Allow Risky tag" />
        </div>
        <Button tone="primary" onClick={() => save()} busy={busy}>Save</Button>

        <div className="border-t border-line pt-5">
          <Field label={s.hasRoomPin ? "Room PIN (set)" : "Room PIN (none)"} htmlFor="a-pin" hint="New joiners need it. People already in don't.">
            <div className="flex gap-2">
              <Input id="a-pin" inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="max-w-32 font-mono tracking-[0.4em]" />
              <Button onClick={() => save({ roomPin: pin })} disabled={pin.length !== 4}>Set</Button>
              {s.hasRoomPin ? <Button tone="ghost" onClick={() => save({ roomPin: null })}>Remove</Button> : null}
            </div>
          </Field>
        </div>
      </div>
    </Section>
  );
}

function People({ slug }: { slug: string }) {
  const toast = useToast();
  const [members, setMembers] = useState<AdminMember[]>([]);
  const [confirm, setConfirm] = useState<string | null>(null);
  const load = useCallback(() => {
    api<{ members: AdminMember[] }>(`${partyApi(slug)}/admin/members`, { slug }).then((r) => setMembers(r.members)).catch(() => {});
  }, [slug]);
  useEffect(load, [load]);

  const remove = async (m: AdminMember) => {
    try {
      await api(`${partyApi(slug)}/admin/members`, { slug, method: "DELETE", body: { memberId: m.id } });
      toast(`${m.name} is out.`);
      setConfirm(null);
      load();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't remove.", "danger");
    }
  };

  return (
    <Section title={`People · ${members.length}`}>
      <ul>
        {members.map((m) => (
          <li key={m.id} className="border-b border-line py-3">
            <div className="flex items-center gap-3">
              <Avatar emoji={m.emoji} color={m.color} size={28} />
              <span className="min-w-0 flex-1 truncate">{m.name}{m.isHost ? <span className="ml-2 font-mono text-xs text-faint">HOST</span> : null}</span>
              <span className="font-mono text-sm text-ink tabular">{m.drops}</span>
            </div>
            <div className="mt-1 flex items-center gap-3 pl-10 font-mono text-xs text-faint">
              <span>{m.devices} device{m.devices === 1 ? "" : "s"}</span>
              <span>{m.hasPin ? "PIN set" : "no PIN"}</span>
              <span>{m.lastSeenAt ? `seen ${timeAgo(m.lastSeenAt)}` : "never back"}</span>
              <span className="flex-1" />
              {m.isHost ? null : confirm === m.id ? (
                <span className="flex gap-3 font-sans text-sm">
                  <button className="text-muted hover:text-ink" onClick={() => setConfirm(null)}>Cancel</button>
                  <button className="text-danger" onClick={() => remove(m)}>Remove + delete their drops</button>
                </span>
              ) : (
                <button className="font-sans text-sm text-muted hover:text-ink" onClick={() => setConfirm(m.id)}>Remove</button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Backup({ slug }: { slug: string }) {
  const [sure, setSure] = useState(false);
  return (
    <Section title="Backup">
      <p className="text-sm text-muted">Every Reel, who dropped it, notes, tags, Hall of Fame, reactions. This spoils everything for you.</p>
      {sure ? (
        <div className="mt-4 flex gap-2">
          <a href={`${partyApi(slug)}/admin/export?format=csv`} className={buttonClass("secondary")}>Download CSV</a>
          <a href={`${partyApi(slug)}/admin/export?format=json`} className={buttonClass("secondary")}>Download JSON</a>
        </div>
      ) : (
        <Button className="mt-4" onClick={() => setSure(true)}>I&apos;m fine being spoiled</Button>
      )}
    </Section>
  );
}

function SeasonControls({ slug, s, onDone }: { slug: string; s: Settings; onDone: () => void }) {
  const toast = useToast();
  const [confirm, setConfirm] = useState<null | "end" | "new">(null);
  const [meetup, setMeetup] = useState("");
  const [busy, setBusy] = useState(false);

  const act = async (body: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try {
      await api(`${partyApi(slug)}/admin/season`, { slug, body });
      toast(msg);
      setConfirm(null);
      onDone();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Didn't work.", "danger");
    } finally {
      setBusy(false);
    }
  };

  const status = s.season.status;
  return (
    <Section title="Season">
      {status === "ended" ? (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => act({ action: "reopen" }, "Reopened.")} busy={busy}>Reopen</Button>
          <Link href={`/p/${slug}/recap`} className={buttonClass("ghost")}>Recap</Link>
        </div>
      ) : confirm === "end" ? (
        <div className="flex items-center gap-2">
          <p className="flex-1 text-sm text-muted">Ends it and opens the recap for everyone.</p>
          <Button tone="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
          <Button tone="danger" onClick={() => act({ action: "end" }, "Party's over.")} busy={busy}>End it</Button>
        </div>
      ) : (
        <Button onClick={() => setConfirm("end")}>End this season</Button>
      )}

      <div className="mt-6 border-t border-line pt-5">
        <p className="text-ink">Season {s.season.number + 1}</p>
        <p className="mt-1 text-sm text-muted">Archives this one (its recap stays) and opens an empty vault for the same friends. Same link.</p>
        {confirm === "new" ? (
          <div className="mt-4 flex flex-col gap-3">
            <Field label="Next watch night (optional)" htmlFor="s-meet">
              <Input id="s-meet" type="datetime-local" value={meetup} onChange={(e) => setMeetup(e.target.value)} className="font-mono" />
            </Field>
            <div className="flex gap-2">
              <Button tone="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
              <Button tone="primary" busy={busy} onClick={() => act({ action: "new", meetupAt: meetup ? new Date(meetup).toISOString() : null }, `Season ${s.season.number + 1} is open.`)}>
                Start Season {s.season.number + 1}
              </Button>
            </div>
          </div>
        ) : (
          <Button className="mt-4" onClick={() => setConfirm("new")}>Start Season {s.season.number + 1}</Button>
        )}
      </div>
    </Section>
  );
}

function HostLink({ slug }: { slug: string }) {
  const toast = useToast();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const rotate = async () => {
    setBusy(true);
    try {
      const r = await api<{ hostToken: string; hostUrl: string }>(`${partyApi(slug)}/admin/host-link`, { slug, body: {} });
      rememberParty({ slug, hostToken: r.hostToken });
      const copied = await copyText(r.hostUrl);
      toast(copied ? "New host link copied. Save it." : "New host link made. Copy it from the Host drawer.");
      setSure(false);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't rotate.", "danger");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Host link">
      <p className="text-sm text-muted">Leaked it? Make a new one. The old link, other host devices and paired TVs all stop working.</p>
      {sure ? (
        <div className="mt-4 flex gap-2">
          <Button tone="ghost" onClick={() => setSure(false)}>Cancel</Button>
          <Button tone="danger" onClick={rotate} busy={busy}>Make a new host link</Button>
        </div>
      ) : (
        <Button className="mt-4" onClick={() => setSure(true)}>New host link</Button>
      )}
    </Section>
  );
}
