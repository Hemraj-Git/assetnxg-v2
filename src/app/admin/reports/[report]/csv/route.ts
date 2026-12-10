import type { NextRequest } from "next/server";
import { getOrgContext } from "@/lib/auth";
import { todayIso } from "@/lib/dates";
import { moduleEnabled } from "@/lib/modules";
import { deskAccess } from "@/lib/procurement";
import { canOpenReport, findReport, parseFilters, toCsv } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";
import { loadReport } from "../../load";

// Export CSV for one report, with the same filters and the same
// people as the screen; dates are ISO (YYYY-MM-DD, timestamps in UTC) as CLAUDE.md asks.
export async function GET(request: NextRequest, { params }: RouteContext<"/admin/reports/[report]/csv">) {
  const org = await getOrgContext();
  if (org.status === "signed-out") return Response.redirect(new URL("/sign-in", request.url), 307);
  if (org.status !== "ok") return new Response("Not found", { status: 404 });
  const { report } = await params;
  const def = findReport(report);
  if (!def || !moduleEnabled(def.module, org.modules)) return new Response("Not found", { status: 404 });
  const supabase = await createClient({ orgId: org.brand.id });
  const access = deskAccess(org.roles, org.modules);
  // A head of department keeps the inventory too (owner, 10-12-2026).
  const heads = access.inventory
    ? true
    : ((await supabase.from("departments").select("id").eq("organization_id", org.brand.id).eq("head_user_id", org.user.id).limit(1)).data ?? []).length > 0;
  if (!canOpenReport(def, { ...access, inventory: heads })) return new Response("Not found", { status: 404 });

  const today = todayIso(org.timeZone);
  const query = Object.fromEntries(request.nextUrl.searchParams.entries());
  const filters = parseFilters(query, today);
  const result = await loadReport(def.key, { supabase, orgId: org.brand.id, timeZone: org.timeZone, filters });

  const range = def.filters.includes("dates") ? `-${filters.from}-to-${filters.to}` : `-${today}`;
  return new Response(toCsv(result), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${def.key}${range}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
