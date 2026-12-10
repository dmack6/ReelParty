import "server-only";
import { z } from "zod";

const schema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  PIN_PEPPER: z.string().min(32, "must be at least 32 characters"),
  CRON_SECRET: z.string().min(32, "must be at least 32 characters").optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

/** Validated server env. Throws a readable error naming the bad variables (never their values). */
export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`ReelParty is missing or has invalid environment variables. ${issues}`);
  }
  cached = parsed.data;
  return cached;
}

/** Which variables are present, as booleans only. Safe to return from /api/health. */
export function envReport() {
  const names = [
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "PIN_PEPPER",
    "CRON_SECRET",
  ] as const;
  const out: Record<string, boolean> = {};
  for (const n of names) out[n] = Boolean(process.env[n]);
  const parsed = schema.safeParse(process.env);
  const problems = parsed.success ? [] : parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  // Optional to boot, but without it the daily keepalive is refused and Supabase may pause the project.
  if (!process.env.CRON_SECRET) problems.push("CRON_SECRET: not set, so the daily keepalive cron can't run");
  return { present: out, problems };
}
