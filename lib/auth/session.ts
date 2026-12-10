import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import { db, bytea, must } from "@/lib/db/server";
import type { MemberRow, PartyRow } from "@/lib/db/types";
import { HttpError } from "@/lib/http";
import { newToken, sha256 } from "@/lib/auth/crypto";

/*
 * Identity without accounts.
 *  - Primary: an httpOnly first-party cookie set by the server. Survives Safari's
 *    7-day purge of script-written storage much better than localStorage.
 *  - Fallback: the same token sent as a header (the client mirrors it in localStorage).
 * Raw tokens are never stored; the DB holds sha256(token).
 */

const MAX_AGE = 60 * 60 * 24 * 400; // browsers cap cookies at 400 days
const short = (partyId: string) => partyId.replace(/-/g, "").slice(0, 12);
export const memberCookie = (partyId: string) => `rp_m_${short(partyId)}`;
export const hostCookie = (partyId: string) => `rp_h_${short(partyId)}`;

function readToken(req: NextRequest, cookieName: string, header: string): string | null {
  const t = req.cookies.get(cookieName)?.value || req.headers.get(header) || null;
  return t && /^[A-Za-z0-9_-]{32,64}$/.test(t) ? t : null;
}

export function setSessionCookie(res: NextResponse, name: string, token: string) {
  res.cookies.set(name, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

const hourAgo = () => new Date(Date.now() - 3600_000).toISOString();

export async function getMember(req: NextRequest, party: PartyRow): Promise<MemberRow | null> {
  const token = readToken(req, memberCookie(party.id), "x-rp-member");
  if (!token) return null;
  const row = must(
    await db()
      .from("member_sessions")
      .select("id, last_used_at, revoked_at, members!inner(*)")
      .eq("token_hash", bytea(sha256(token)))
      .is("revoked_at", null)
      .maybeSingle<{ id: string; last_used_at: string | null; members: MemberRow }>(),
  );
  if (!row || row.members.party_id !== party.id) return null;

  // Touch at most hourly so busy dashboards don't write on every poll.
  if (!row.last_used_at || row.last_used_at < hourAgo()) {
    const now = new Date().toISOString();
    await Promise.all([
      db().from("member_sessions").update({ last_used_at: now }).eq("id", row.id),
      db().from("members").update({ last_seen_at: now }).eq("id", row.members.id),
    ]);
  }
  return row.members;
}

export async function requireMember(req: NextRequest, party: PartyRow): Promise<MemberRow> {
  const m = await getMember(req, party);
  if (!m) throw new HttpError(401, "not_member", "Join the party first.");
  return m;
}

export type HostScope = "master" | "host" | "screen";

export async function getHost(req: NextRequest, party: PartyRow): Promise<{ scope: HostScope } | null> {
  const token = readToken(req, hostCookie(party.id), "x-rp-host");
  if (!token) return null;
  const row = must(
    await db()
      .from("host_sessions")
      .select("id, scope, party_id, last_used_at")
      .eq("token_hash", bytea(sha256(token)))
      .is("revoked_at", null)
      .maybeSingle<{ id: string; scope: HostScope; party_id: string; last_used_at: string | null }>(),
  );
  if (!row || row.party_id !== party.id) return null;
  if (!row.last_used_at || row.last_used_at < hourAgo()) {
    await db().from("host_sessions").update({ last_used_at: new Date().toISOString() }).eq("id", row.id);
  }
  return { scope: row.scope };
}

/** Host or master only. Screens (paired TVs) can run watch night but never change settings. */
export async function requireHost(req: NextRequest, party: PartyRow) {
  const h = await getHost(req, party);
  if (!h || h.scope === "screen") throw new HttpError(403, "not_host", "Only the host can do that.");
  return h;
}

/** Create a new device session for a member and return the raw token (shown once). */
export async function createMemberSession(memberId: string, label: string | null): Promise<string> {
  const token = newToken();
  must(
    await db()
      .from("member_sessions")
      .insert({ member_id: memberId, token_hash: bytea(sha256(token)), label: label?.slice(0, 40) ?? null }),
  );
  return token;
}

/** "iPhone · Safari"-style label from the user agent, for the host's device list. */
export function deviceLabel(req: NextRequest): string | null {
  const ua = req.headers.get("user-agent") ?? "";
  const device = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : null;
  const browser = /CriOS|Chrome/.test(ua) ? "Chrome" : /FxiOS|Firefox/.test(ua) ? "Firefox" : /Safari/.test(ua) ? "Safari" : null;
  return [device, browser].filter(Boolean).join(" · ") || null;
}
