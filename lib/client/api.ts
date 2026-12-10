"use client";

import { getParty } from "@/lib/client/store";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** JSON fetch for /api/parties/[slug]/... with the localStorage token mirror as a header fallback. */
export async function api<T>(
  path: string,
  opts: { method?: string; body?: unknown; slug?: string; signal?: AbortSignal } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  if (opts.slug) {
    const known = getParty(opts.slug);
    if (known?.memberToken) headers["x-rp-member"] = known.memberToken;
    if (known?.hostToken) headers["x-rp-host"] = known.hostToken;
  }
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? (opts.body === undefined ? "GET" : "POST"),
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      credentials: "same-origin",
      signal: opts.signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError(0, "offline", "No connection. Try again when you're back online.");
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const e = (data.error ?? {}) as { code?: string; message?: string } & Record<string, unknown>;
    throw new ApiError(res.status, e.code ?? "error", e.message ?? "Something went wrong.", e);
  }
  return data as T;
}

export const partyApi = (slug: string) => `/api/parties/${encodeURIComponent(slug)}`;
