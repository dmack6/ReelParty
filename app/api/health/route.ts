import { db } from "@/lib/db/server";
import { envReport } from "@/lib/env";
import { ok } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * Setup check. Open /api/health after deploying.
 * Reports which variables are set (true/false, never values) and whether the
 * database is reachable with the migration applied.
 */
export async function GET() {
  const report = envReport();
  let database: "ok" | "unreachable" | "migration_missing" | "skipped" = "skipped";
  let detail: string | null = null;

  if (!report.problems.some((p) => !p.startsWith("CRON_SECRET"))) {
    try {
      const { error } = await db().from("parties").select("id", { head: true, count: "exact" }).limit(1);
      if (!error) {
        // 0002 adds access_codes.host_session_id (TV pairing). Check it ran too.
        const m2 = await db().from("access_codes").select("host_session_id", { head: true, count: "exact" }).limit(1);
        if (m2.error) {
          database = "migration_missing";
          detail = "Run supabase/migrations/0002_watch_and_pairing.sql in the Supabase SQL editor.";
        } else database = "ok";
      }
      else if (error.code === "42P01" || /does not exist|schema cache/i.test(error.message)) {
        database = "migration_missing";
        detail = "Run supabase/migrations/0001_init.sql in the Supabase SQL editor.";
      } else {
        database = "unreachable";
        detail = "Check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.";
      }
    } catch {
      database = "unreachable";
      detail = "Check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.";
    }
  }

  const healthy = report.problems.length === 0 && database === "ok";
  return ok({ healthy, env: report.present, problems: report.problems, database, detail }, { status: healthy ? 200 : 503 });
}
