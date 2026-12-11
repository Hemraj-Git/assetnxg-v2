import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAdmin, requireMember } from "@/lib/auth";
import { PROCUREMENT_HOME } from "@/lib/procurement";
import { renderStamp } from "@/lib/render-stamp";
import { startWorkspace } from "@/lib/workspace-server";
import { DashboardView } from "./dashboard-view";

export const metadata: Metadata = { title: "Dashboard" };

// Dashboard (02 "Dashboard"). The figures are kept in the browser (TanStack
// Query, /api/q/dashboard); this page decides who sees it, and `renderedAt`
// (new after each save's refresh) reloads them.
export default async function DashboardPage() {
  // The dashboard is for Admins. Other staff start on their procurement
  // overview, or in Mobile on a phone or tablet (owner, 02-12-2026).
  const { ctx } = await requireMember();
  if (!isAdmin(ctx.roles)) redirect((await startWorkspace(ctx)) === "mobile" ? "/mobile" : PROCUREMENT_HOME);
  return <DashboardView orgId={ctx.brand.id} orgName={ctx.brand.name} modules={[...ctx.modules]} timeZone={ctx.timeZone} renderedAt={renderStamp()} />;
}
