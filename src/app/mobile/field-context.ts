import "server-only";

import { notFound, redirect } from "next/navigation";
import { getOrgContext } from "@/lib/auth";
import { fieldRole, hasTab, homeTab, TAB_HREF, type FieldRole, type FieldTab } from "@/lib/field";
import { createClient } from "@/lib/supabase/server";

/**
 * Every field-app page starts here (01: Admins use the desk; everyone else
 * the field app). Signed out → sign-in; Admins → the desk; a tab the role
 * doesn't have → the role's home tab. Data is read as the person, so RLS
 * shows only their own work.
 */
export async function requireField(options: { tab?: FieldTab; next?: string } = {}) {
  const ctx = await getOrgContext();
  if (ctx.status === "signed-out") redirect(`/sign-in?next=${encodeURIComponent(options.next ?? "/mobile")}`);
  if (ctx.status !== "ok") notFound();
  const role: FieldRole | null = fieldRole(ctx.roles);
  if (!role) redirect("/admin");
  if (options.tab && !hasTab(role, options.tab)) redirect(TAB_HREF[homeTab(role)]);
  const supabase = await createClient({ orgId: ctx.brand.id });
  return { ctx, supabase, role };
}
