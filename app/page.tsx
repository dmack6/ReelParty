"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, buttonClass, Eyebrow, Input } from "@/components/ui/primitives";
import { knownParties, type KnownParty } from "@/lib/client/store";

/** Pull a party slug out of a pasted invite link (or a bare slug). */
function slugFrom(text: string): string | null {
  const m = /\/p\/([a-z0-9-]+)/i.exec(text) ?? /^([a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{6,})$/i.exec(text.trim());
  return m?.[1]?.toLowerCase() ?? null;
}

export default function Home() {
  const router = useRouter();
  const [parties, setParties] = useState<KnownParty[]>([]);
  const [link, setLink] = useState("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => setParties(knownParties()), []);

  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const slug = slugFrom(link);
    if (!slug) return setErr("That doesn't look like a party link.");
    router.push(`/p/${slug}`);
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col px-6 pt-[max(3rem,env(safe-area-inset-top))] pb-10">
      <header>
        <h1 className="font-display text-7xl leading-[0.9]">ReelParty</h1>
        <p className="mt-4 max-w-sm text-muted">
          Everyone drops Reels into a locked vault for months. Nobody sees them until you&apos;re all on the same couch.
        </p>
      </header>

      <section className="mt-12 flex flex-col gap-3">
        <Link href="/create" className={buttonClass("primary", "lg", "w-full")}>
          Start a party
        </Link>
        <form onSubmit={go} className="flex gap-2">
          <Input
            aria-label="Party link"
            placeholder="Got a link? Paste it here"
            value={link}
            onChange={(e) => {
              setLink(e.target.value);
              setErr(null);
            }}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
          />
          <Button type="submit" disabled={!link.trim()}>
            Go
          </Button>
        </form>
        {err ? <p className="text-sm text-danger">{err}</p> : null}
      </section>

      {parties.length ? (
        <section className="mt-14">
          <Eyebrow>Your parties</Eyebrow>
          <ul>
            {parties.map((p) => (
              <li key={p.slug} className="border-b border-line">
                <Link href={`/p/${p.slug}`} className="flex items-center gap-3 py-3.5 transition-colors duration-150 hover:text-accent">
                  <span className="text-xl">{p.emoji}</span>
                  <span className="flex-1 truncate">{p.name || p.slug}</span>
                  {p.hostToken ? <span className="font-mono text-xs uppercase tracking-widest text-faint">Host</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
