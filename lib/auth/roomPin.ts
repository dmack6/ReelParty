import "server-only";
import type { NextRequest } from "next/server";
import type { PartyRow } from "@/lib/db/types";
import { HttpError, clientIp } from "@/lib/http";
import { limit } from "@/lib/ratelimit";
import { hashPin, matchesStored } from "@/lib/auth/crypto";

/**
 * Gate for anything a non-member can do on a PIN-protected party.
 * 10 guesses per IP per 15 min, and 30 per party per 15 min across all IPs,
 * so 10,000 combinations can't be walked.
 */
export async function checkRoomPin(req: NextRequest, party: PartyRow, pin: string | null | undefined) {
  if (!party.room_pin_hash) return;
  await limit(`pin:ip:${clientIp(req)}:${party.id}`, 900, 10, { message: "Too many PIN guesses. Wait 15 minutes." });
  await limit(`pin:party:${party.id}`, 900, 30, { message: "Too many PIN guesses on this party. Wait 15 minutes." });
  if (!pin || !matchesStored(hashPin(pin, party.id), party.room_pin_hash)) {
    throw new HttpError(403, "bad_pin", "Wrong PIN. Ask whoever sent the link.");
  }
}
