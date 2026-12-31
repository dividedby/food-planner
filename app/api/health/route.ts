import { getDb } from "@/lib/db/client";
import { household } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

// Reachable without signing in (proxy.ts), so it says nothing more than this.
export function GET() {
  let ok = true;
  try {
    // A real table, so an unmigrated database fails.
    getDb().select().from(household).limit(1).all();
  } catch (error) {
    console.error("health: cannot read the database:", error);
    ok = false;
  }
  return Response.json(
    { ok, revision: process.env.APP_REVISION || "unknown" },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
