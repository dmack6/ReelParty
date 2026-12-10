"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { buttonClass } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, partyApi } from "@/lib/client/api";
import { rememberParty } from "@/lib/client/store";
import { JoinScreen } from "@/components/party/join-screen";
import { VaultScreen } from "@/components/party/vault-screen";
import type { SessionResponse, Shell } from "@/components/party/types";

type State = { kind: "loading" } | { kind: "missing" } | { kind: "error"; message: string } | { kind: "ready"; shell: Shell };

export function PartyApp({ slug }: { slug: string }) {
  const params = useSearchParams();
  const toast = useToast();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [joining, setJoining] = useState(false); // host-not-player chose "join as a player"
  // A Reel handed to us by the iOS Shortcut or the Android share target (?add=...).
  const [pendingAdd, setPendingAdd] = useState<string | null>(null);
  const booted = useRef(false);

  const loadShell = useCallback(async () => {
    try {
      const shell = await api<Shell>(partyApi(slug), { slug });
      rememberParty({ slug, name: shell.party.name, emoji: shell.party.emoji });
      setState({ kind: "ready", shell });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setState({ kind: "missing" });
      else setState({ kind: "error", message: e instanceof ApiError ? e.message : "Couldn't load the party." });
    }
  }, [slug]);

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    const hostToken = params.get("host");
    const add = params.get("add");
    if (add) setPendingAdd(add);

    // Strip secrets and one-shot params from the address bar right away.
    if (hostToken || add) {
      const url = new URL(window.location.href);
      url.searchParams.delete("host");
      url.searchParams.delete("add");
      window.history.replaceState(null, "", url.pathname + (url.search || ""));
    }

    (async () => {
      if (hostToken && /^[A-Za-z0-9_-]{32,64}$/.test(hostToken)) {
        try {
          await api(`${partyApi(slug)}/host/claim`, { body: { token: hostToken } });
          rememberParty({ slug, hostToken });
          toast("Host controls on.");
        } catch (e) {
          toast(e instanceof ApiError ? e.message : "That host link didn't work.", "danger");
        }
      }
      await loadShell();
    })();
  }, [params, slug, loadShell, toast]);

  const onJoined = useCallback(
    async (res: SessionResponse) => {
      if (res.token) rememberParty({ slug, memberToken: res.token });
      setJoining(false);
      await loadShell();
    },
    [slug, loadShell],
  );

  if (state.kind === "loading") return <Skeleton />;
  if (state.kind === "missing") {
    return (
      <Centered>
        <h1 className="font-display text-5xl leading-none">No party here</h1>
        <p className="mt-4 text-muted">Check the link. Party links are long on purpose, so one wrong letter breaks it.</p>
        <Link href="/" className={buttonClass("secondary", "md", "mt-8")}>
          Home
        </Link>
      </Centered>
    );
  }
  if (state.kind === "error") {
    return (
      <Centered>
        <h1 className="font-display text-5xl leading-none">Hm.</h1>
        <p className="mt-4 text-muted">{state.message}</p>
        <button className={buttonClass("secondary", "md", "mt-8")} onClick={() => { setState({ kind: "loading" }); void loadShell(); }}>
          Try again
        </button>
      </Centered>
    );
  }

  const { shell } = state;
  const knownHost = Boolean(shell.host && shell.host.scope !== "screen");

  if ((!shell.me && !shell.host) || joining) {
    return <JoinScreen slug={slug} shell={shell} onJoined={onJoined} onCancel={joining ? () => setJoining(false) : undefined} />;
  }

  return (
    <VaultScreen
      slug={slug}
      shell={shell}
      isHost={knownHost}
      pendingAdd={pendingAdd}
      clearPendingAdd={() => setPendingAdd(null)}
      onJoinAsPlayer={() => setJoining(true)}
    />
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto min-h-dvh max-w-xl px-6 pt-[max(4rem,env(safe-area-inset-top))]">{children}</main>;
}

function Skeleton() {
  return (
    <main className="mx-auto max-w-xl px-6 pt-[max(3rem,env(safe-area-inset-top))]" aria-busy>
      <div className="h-14 w-2/3 rounded-sm bg-surface" />
      <div className="mt-4 h-4 w-1/3 rounded-sm bg-surface" />
      <div className="mt-12 h-20 rounded-sm bg-surface" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="mt-3 h-10 rounded-sm bg-surface" />
      ))}
    </main>
  );
}
