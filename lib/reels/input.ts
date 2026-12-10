import { z } from "zod";
import { VIBES } from "@/lib/db/types";
import { cleanText } from "@/lib/sanitize";
import { UUID_RE } from "@/lib/http";

/** Optional extras on a drop. Shared by submit (POST) and edit (PATCH). */
export const ReelExtras = z.object({
  vibe: z.enum(VIBES).nullish(),
  note: z.string().max(1000).nullish(),
  dedicatedTo: z.string().regex(UUID_RE).nullish(), // a member id
  dedicationText: z.string().max(200).nullish(), // free text when the person isn't in the party
});

export function cleanExtras(x: z.infer<typeof ReelExtras>) {
  return {
    vibe: x.vibe ?? null,
    note: cleanText(x.note, 140),
    dedicatedTo: x.dedicatedTo ?? null,
    dedicationText: x.dedicatedTo ? null : cleanText(x.dedicationText, 40),
  };
}
