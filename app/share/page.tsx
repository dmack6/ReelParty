"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { buttonClass, Eyebrow } from "@/components/ui/primitives";
import { knownParties, type KnownParty } from "@/lib/client/store";
import { extractInstagramUrl } from "@/lib/instagram/parse";

/**
 * Android Web Share Target lands here: Instagram → Share → ReelParty.
 * Instagram puts the link in `text` (sometimes `url`), often with extra words around it.
 */
function ShareInner() {
  const params = useSearchParams();
  const router = useRouter();
  const [parties, setParties] = useState<KnownParty[] | null>(null);

  const shared = [params.get("url"), params.get("text"), params.get("title")].filter(Boolean).join(" ");
  const link = extractInstagramUrl(shared);

  useEffect(() => {
    const list = knownParties();
    if (link && list.length === 1) {
      router.replace(`/p/${list[0]!.slug}?add=${encodeURIComponent(link)}`);
      return;
    }
    setParties(list);
  }, [link, router]);

  if (!link) {
    return (
      <Shell>
        <h1 className="font-display text-5xl leading-none">Nothing to drop</h1>
        <p className="mt-4 text-muted">That share didn&apos;t include an Instagram link. Try Share → Copy link, then paste it in the app.</p>
        <Link href="/" className={buttonClass("secondary", "md", "mt-8")}>
          Open ReelParty
        </Link>
      </Shell>
    );
  }
  if (parties === null) return <Shell><p className="font-mono text-sm text-muted">Opening…</p></Shell>;
  if (!parties.length) {
    return (
      <Shell>
        <h1 className="font-display text-5xl leading-none">Which party?</h1>
        <p className="mt-4 text-muted">This phone hasn&apos;t joined one yet. Open your invite link first, then share again.</p>
      </Shell>
    );
  }
  return (
    <Shell>
      <h1 className="font-display text-5xl leading-none">Drop it where?</h1>
      <p className="mt-3 break-all font-mono text-xs text-faint">{link}</p>
      <div className="mt-8">
        <Eyebrow>Your parties</Eyebrow>
        <ul>
          {parties.map((p) => (
            <li key={p.slug} className="border-b border-line">
              <Link
                href={`/p/${p.slug}?add=${encodeURIComponent(link)}`}
                className="flex items-center gap-3 py-4 transition-colors duration-150 hover:text-accent"
              >
                <span className="text-xl">{p.emoji}</span>
                <span className="flex-1 truncate">{p.name || p.slug}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto min-h-dvh max-w-xl px-6 pt-[max(3rem,env(safe-area-inset-top))] pb-12">{children}</main>;
}

export default function SharePage() {
  return (
    <Suspense fallback={null}>
      <ShareInner />
    </Suspense>
  );
}
