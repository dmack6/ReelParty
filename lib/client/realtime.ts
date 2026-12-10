"use client";

import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";

let client: SupabaseClient | null | undefined;

/** Browser Supabase client, used only for Realtime Broadcast. Null if the public env vars aren't set. */
export function realtimeClient(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  client = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  return client;
}

export type Handlers = Record<string, (payload: Record<string, unknown>) => void>;

/**
 * Subscribe to one broadcast channel. Handlers can change every render without
 * resubscribing. Returns `send` (null until connected) and whether we're live.
 * `presenceKey` joins Presence so the TV can count who's on the couch.
 */
export function useChannel(topic: string | null, handlers: Handlers, presence?: { key: string; meta: Record<string, unknown> }) {
  const latest = useRef(handlers);
  latest.current = handlers;
  const [channel, setChannel] = useState<RealtimeChannel | null>(null);
  const [live, setLive] = useState(false);
  const [present, setPresent] = useState<Record<string, unknown>[]>([]);
  const presenceKey = presence?.key;
  const presenceMeta = JSON.stringify(presence?.meta ?? null);

  useEffect(() => {
    const rt = realtimeClient();
    if (!rt || !topic) return;
    const ch = rt.channel(topic, {
      config: { broadcast: { self: false, ack: false }, ...(presenceKey ? { presence: { key: presenceKey } } : {}) },
    });
    for (const event of ["state", "react", "hello"]) {
      ch.on("broadcast", { event }, (msg) => latest.current[event]?.((msg.payload ?? {}) as Record<string, unknown>));
    }
    if (presenceKey) {
      ch.on("presence", { event: "sync" }, () => {
        const s = ch.presenceState() as Record<string, Record<string, unknown>[]>;
        setPresent(Object.values(s).map((arr) => arr[0] ?? {}));
      });
    }
    ch.subscribe(async (status) => {
      setLive(status === "SUBSCRIBED");
      if (status === "SUBSCRIBED" && presenceKey) await ch.track(JSON.parse(presenceMeta) ?? {});
    });
    setChannel(ch);
    return () => {
      setLive(false);
      setChannel(null);
      void rt.removeChannel(ch);
    };
  }, [topic, presenceKey, presenceMeta]);

  const send = channel && live ? (event: string, payload: Record<string, unknown>) => void channel.send({ type: "broadcast", event, payload }) : null;
  return { send, live, present };
}

/**
 * Keep a piece of server state fresh: refetch on a realtime "state" hint, and
 * poll as a fallback (fast when realtime is down, slow when it's up).
 */
export function useHintedPoll(fetcher: () => Promise<void>, ctlTopic: string | null, opts: { fastMs?: number; slowMs?: number } = {}) {
  const f = useRef(fetcher);
  f.current = fetcher;
  const lastVersion = useRef(-1);
  const { live } = useChannel(ctlTopic, {
    state: (p) => {
      const v = typeof p.v === "number" ? p.v : -1;
      if (v !== lastVersion.current) {
        lastVersion.current = v;
        void f.current();
      }
    },
  });
  useEffect(() => {
    const ms = live ? (opts.slowMs ?? 15_000) : (opts.fastMs ?? 2_000);
    const t = setInterval(() => document.visibilityState === "visible" && void f.current(), ms);
    const onVis = () => document.visibilityState === "visible" && void f.current();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [live, opts.fastMs, opts.slowMs]);
  return { live };
}
