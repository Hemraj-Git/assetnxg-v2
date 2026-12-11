import "server-only";

import { myPendingApprovals } from "@/lib/approvals-server";
import type { getOrgContext } from "@/lib/auth";
import type { NavBadges } from "@/lib/query/shell";
import { countRoleWork } from "@/lib/requisitions-server";
import { createClient } from "@/lib/supabase/server";

type OkContext = Extract<Awaited<ReturnType<typeof getOrgContext>>, { status: "ok" }>;

/** The desk menu's badges: what waits for this person in procurement (steps
 *  to decide, plus their role's work). Nothing without the module. */
export async function loadNavBadges(ctx: OkContext): Promise<NavBadges> {
  if (!ctx.modules.includes("procurement")) return {};
  const supabase = await createClient({ orgId: ctx.brand.id });
  // A badge that can't be counted shows none rather than breaking the menu.
  const [waiting, work] = await Promise.all([
    myPendingApprovals(ctx.brand.id).catch(() => []),
    countRoleWork(supabase, ctx.brand.id, { me: ctx.user.id, roles: ctx.roles }),
  ]);
  return { "/admin/procurement": waiting.length + work };
}
