import "server-only";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

/** 256-bit URL-safe secret for member, host and screen sessions. */
export const newToken = () => randomBytes(32).toString("base64url");

export const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest();

/**
 * PINs have tiny keyspaces, so they're HMAC'd with a server pepper and scoped to
 * their owner (party id for room PINs, member id for personal PINs).
 * Brute force is stopped by rate limits, not by the hash.
 */
export const hashPin = (pin: string, scope: string) =>
  createHmac("sha256", env().PIN_PEPPER).update(`${scope}:${pin}`, "utf8").digest();

/** Compare a computed hash to a bytea value read back from PostgREST ("\\x..." hex). */
export function matchesStored(computed: Buffer, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const hex = stored.startsWith("\\x") ? stored.slice(2) : stored;
  const buf = Buffer.from(hex, "hex");
  return buf.length === computed.length && timingSafeEqual(buf, computed);
}

// No 0/O/1/I/L: these get read aloud across a living room.
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export function newShortCode(len = 6): string {
  let out = "";
  for (let i = 0; i < len; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return out;
}
export const normalizeShortCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
