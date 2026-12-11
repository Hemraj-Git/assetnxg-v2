import "server-only";

import { unstable_rethrow } from "next/navigation";
import { getOrgContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { apiFailure, type ApiFailure } from "./route-errors";

// The /api/q endpoints that TanStack Query reads from (CLAUDE.md,
// Architecture). Each one is a GET that checks who is asking exactly as a
// page does (getOrgContext: signed in, a member of this client, not paused),
// then runs an existing server loader with the user's own session and the
// x-org-id header, so RLS applies as everywhere else. Answers are never
// cached by the browser or any proxy.

type OkContext = Extract<Awaited<ReturnType<typeof getOrgContext>>, { status: "ok" }>;
export type ApiMember = { ctx: OkContext; supabase: Awaited<ReturnType<typeof createClient>> };

const NO_STORE = { "cache-control": "private, no-store" };

function fail(f: ApiFailure) {
  return Response.json({ error: f.message }, { status: f.status, headers: NO_STORE });
}

/**
 * A GET handler for one /api/q endpoint. `allow` narrows who may ask (e.g.
 * Admins only); the database checks every row again regardless.
 */
export function apiRoute<T>(
  load: (member: ApiMember, request: Request) => Promise<T>,
  allow: (member: ApiMember, request: Request) => boolean | Promise<boolean> = () => true,
) {
  return async function GET(request: Request): Promise<Response> {
    try {
      const ctx = await getOrgContext();
      if (ctx.status === "signed-out") return fail(apiFailure("signed-out"));
      if (ctx.status !== "ok") return fail(apiFailure("forbidden"));
      const member = { ctx, supabase: await createClient({ orgId: ctx.brand.id }) };
      if (!(await allow(member, request))) return fail(apiFailure("forbidden"));
      const data = await load(member, request);
      return Response.json(data, { headers: NO_STORE });
    } catch (error) {
      // Next.js's own signals (a redirect to set a password, for one) pass through.
      unstable_rethrow(error);
      console.error("api/q failed", error);
      return fail(apiFailure("failed"));
    }
  };
}
