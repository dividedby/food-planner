// Runs before every request. Deliberately no `config.matcher`: one could skip a
// path.
import { type NextRequest, NextResponse } from "next/server";
import { checkAccess } from "@/lib/access";

export async function proxy(request: NextRequest) {
  if (process.env.NODE_ENV !== "production") return;
  // The container healthcheck and the deploy have no token.
  if (
    request.nextUrl.pathname === "/api/health" &&
    (request.method === "GET" || request.method === "HEAD")
  ) {
    // Next cuts a trailing `.rsc` off the path before we see it. The rewrite
    // makes sure only the health route can answer an unchecked request.
    return NextResponse.rewrite(new URL("/api/health", request.url));
  }

  const verdict = await checkAccess(
    request.headers.get("cf-access-jwt-assertion"),
  );
  if (verdict.ok) return;

  console.warn(`access: ${verdict.status} ${verdict.reason}`);
  return new Response(verdict.status === 403 ? "Forbidden" : "Unavailable", {
    status: verdict.status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}
