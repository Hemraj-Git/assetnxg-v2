import "server-only";

import { type getOrgContext, keepsInventory } from "@/lib/auth";
import { moduleEnabled } from "@/lib/modules";
import { deskAccess } from "@/lib/procurement";
import { canOpenReport, findReport, type ReportDef, type ReportFilters, type ReportResult } from "@/lib/reports";
import type { createClient } from "@/lib/supabase/server";
import { loadAssignees } from "../work-orders/data";
import { loadReport } from "./load";
import type { PlaceOption } from "./report-parts";

type OkContext = Extract<Awaited<ReturnType<typeof getOrgContext>>, { status: "ok" }>;
type Supabase = Awaited<ReturnType<typeof createClient>>;

/** The report, if this person may open it (as requireReports and the page). */
export async function openableReport(member: { ctx: OkContext; supabase: Supabase }, key: string): Promise<ReportDef | null> {
  const def = findReport(key);
  if (!def || !moduleEnabled(def.module, member.ctx.modules)) return null;
  const base = deskAccess(member.ctx.roles, member.ctx.modules);
  const access = { ...base, inventory: await keepsInventory(member) };
  if (!access.reports && !access.inventory) return null;
  return canOpenReport(def, access) ? def : null;
}

export type ReportPageData = {
  result: ReportResult;
  places: PlaceOption[];
  people: { id: string; name: string }[];
  departments: { id: string; name: string }[];
};

/** One report's rows and the choices for its filters. */
export async function loadReportPage(supabase: Supabase, ctx: OkContext, def: ReportDef, filters: ReportFilters): Promise<ReportPageData> {
  const org = ctx.brand.id;
  const [result, placeRows, people, departmentRows] = await Promise.all([
    loadReport(def.key, { supabase, orgId: org, timeZone: ctx.timeZone, filters }),
    def.filters.includes("place")
      ? Promise.all([
          supabase.from("campuses").select("id, name").eq("organization_id", org),
          supabase.from("buildings").select("id, name, campus_id").eq("organization_id", org),
          supabase.from("rooms").select("id, name, building_id").eq("organization_id", org),
        ])
      : null,
    def.filters.includes("person") ? loadAssignees(supabase, org) : Promise.resolve([]),
    def.filters.includes("department") ? supabase.from("departments").select("id, name").eq("organization_id", org).order("name") : Promise.resolve({ data: [] }),
  ]);

  const places: PlaceOption[] = [];
  if (placeRows) {
    const [c, b, r] = placeRows;
    const byName = <T extends { name: string }>(x: T, y: T) => x.name.localeCompare(y.name, "en", { sensitivity: "base", numeric: true });
    for (const campus of [...(c.data ?? [])].sort(byName)) {
      places.push({ value: `campus:${campus.id}`, label: campus.name, depth: 0 });
      for (const building of (b.data ?? []).filter((x) => x.campus_id === campus.id).sort(byName)) {
        places.push({ value: `building:${building.id}`, label: building.name, depth: 1 });
        for (const room of (r.data ?? []).filter((x) => x.building_id === building.id).sort(byName)) {
          places.push({ value: `room:${room.id}`, label: room.name, depth: 2 });
        }
      }
    }
  }
  return {
    result,
    places,
    people: people.map((p) => ({ id: p.id, name: p.name })),
    departments: (departmentRows.data ?? []).map((d) => ({ id: d.id, name: d.name })),
  };
}
