import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const ok = <T>(data: T, init?: ResponseInit) => NextResponse.json(data, init);

export function fail(status: number, code: string, message: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: { code, message, ...extra } }, { status });
}

/** Parse and validate a JSON body. Bodies over 8 KB are rejected before parsing. */
export async function body<S extends z.ZodType>(req: NextRequest, schema: S): Promise<z.infer<S>> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 8192) throw new HttpError(413, "too_large", "That's a lot of text. Trim it.");
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "bad_json", "Couldn't read that request.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new HttpError(400, "invalid", first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid input.");
  }
  return parsed.data;
}

/** Best-effort client IP (Vercel sets x-forwarded-for). Only ever used as a rate-limit key. */
export function clientIp(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

export function origin(req: NextRequest): string {
  const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host;
  return `${proto}://${host}`;
}

/** Wrap a route handler: HttpError → JSON error, anything else → logged 500 with no internals leaked. */
export function handler<C>(fn: (req: NextRequest, ctx: C) => Promise<Response>) {
  return async (req: NextRequest, ctx: C): Promise<Response> => {
    try {
      return await fn(req, ctx);
    } catch (err) {
      if (err instanceof HttpError) return fail(err.status, err.code, err.message, err.extra);
      console.error("[reelparty]", req.method, req.nextUrl.pathname, err);
      return fail(500, "server_error", "Something broke on our end. Try again in a sec.");
    }
  };
}

export type SlugCtx = { params: Promise<{ slug: string }> };
export type ReelCtx = { params: Promise<{ slug: string; id: string }> };

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
