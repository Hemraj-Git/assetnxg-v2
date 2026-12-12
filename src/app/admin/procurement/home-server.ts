import "server-only";

import type { getOrgContext } from "@/lib/auth";
import { todayIso } from "@/lib/dates";
import { currencySymbol } from "@/lib/money";
import { deskAccess } from "@/lib/procurement";
import { loadProcurementAnalytics } from "@/lib/procurement-analytics-server";
import { loadProcurementDashboard, type DashEvent } from "@/lib/procurement-dashboard-server";
import type { DashInput } from "@/lib/procurement-dashboard";
import type { createClient } from "@/lib/supabase/server";

type OkContext = Extract<Awaited<ReturnType<typeof getOrgContext>>, { status: "ok" }>;
type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Who may open procurement home: staff of a client with procurement (as requireProcurementStaff). */
export function seesProcurementHome(ctx: OkContext): boolean {
  if (!ctx.modules.includes("procurement")) return false;
  const a = deskAccess(ctx.roles, ctx.modules);
  return a.staff || a.procurement || a.admin;
}

/** Who sees the organisation's figures (the procurement roles and Admins). */
export function seesProcurementFigures(ctx: OkContext): boolean {
  const a = deskAccess(ctx.roles, ctx.modules);
  return ctx.modules.includes("procurement") && (a.procurement || a.admin);
}

export type ProcurementHomeData = { input: DashInput; events: DashEvent[]; currency: string; today: string };

export async function loadProcurementHome(supabase: Supabase, ctx: OkContext): Promise<ProcurementHomeData> {
  const today = todayIso(ctx.timeZone);
  const [{ input, events }, org] = await Promise.all([
    loadProcurementDashboard(supabase, ctx.brand.id, ctx.user.id, ctx.roles, today),
    supabase.from("organizations").select("currency, locale").eq("id", ctx.brand.id).maybeSingle(),
  ]);
  return { input, events, currency: currencySymbol(org.data?.currency ?? "INR", org.data?.locale ?? "en-IN"), today };
}

/** The financial year so far (from 1 April), by department (owner, 28-11-2026). */
export function financialYearStart(today: string): string {
  return Number(today.slice(5, 7)) >= 4 ? `${today.slice(0, 4)}-04-01` : `${Number(today.slice(0, 4)) - 1}-04-01`;
}

export type ProcurementAnalyticsData = Awaited<ReturnType<typeof loadProcurementAnalytics>> & { from: string };

export async function loadHomeAnalytics(supabase: Supabase, ctx: OkContext): Promise<ProcurementAnalyticsData> {
  const today = todayIso(ctx.timeZone);
  const from = financialYearStart(today);
  return { ...(await loadProcurementAnalytics(supabase, ctx.brand.id, ctx.timeZone, from, today)), from };
}
