import type { Metadata } from "next";
import { todayIso } from "@/lib/dates";
import { requireField } from "../../field-context";
import { placeText } from "../../jobs/data";
import { InspectionsView, type FieldInspectionRow } from "./inspections-view";

export const metadata: Metadata = { title: "Inspections" };

/** The instant n days ago, for "finished lately" lists. */
const sinceDaysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

// Inspections assigned to me (v1 field app, canvas "Inspections"): to do,
// passed, defects found. One not yet open says when it can start.
export default async function InspectionsPage() {
  const { ctx, supabase } = await requireField({ tab: "Inspections", next: "/mobile/inspections" });
  const since = sinceDaysAgo(60);
  const { data } = await supabase
    .from("inspections")
    .select("id, code, title, status, result, due_on, completed_at, repeats, asset_id, room_id")
    .eq("organization_id", ctx.brand.id)
    .eq("assigned_to", ctx.user.id)
    .or(`status.in.(scheduled,in_progress),completed_at.gte.${since}`)
    .limit(500);
  const list = data ?? [];
  const assetIds = [...new Set(list.map((i) => i.asset_id).filter((x): x is string => Boolean(x)))];
  const a = assetIds.length ? await supabase.from("assets").select("id, name, code, room_id").in("id", assetIds) : { data: [] };
  const asset = new Map((a.data ?? []).map((x) => [x.id, x]));
  const roomIds = [...new Set(list.map((i) => i.room_id ?? (i.asset_id ? asset.get(i.asset_id)?.room_id : null)).filter((x): x is string => Boolean(x)))];
  const r = roomIds.length ? await supabase.from("rooms").select("id, name, code, building_id").in("id", roomIds) : { data: [] };
  const bIds = [...new Set((r.data ?? []).map((x) => x.building_id))];
  const b = bIds.length ? await supabase.from("buildings").select("id, name").in("id", bIds) : { data: [] };
  const building = new Map((b.data ?? []).map((x) => [x.id, x.name]));
  const room = new Map((r.data ?? []).map((x) => [x.id, { name: x.name, code: x.code, building: building.get(x.building_id) ?? "" }]));

  const rows: FieldInspectionRow[] = list.map((i) => {
    const ast = i.asset_id ? asset.get(i.asset_id) : undefined;
    return {
      id: i.id,
      code: i.code,
      title: i.title,
      status: i.status,
      result: i.result,
      dueOn: i.due_on,
      completedAt: i.completed_at,
      completedOn: i.completed_at ? todayIso(ctx.timeZone, new Date(i.completed_at)) : null,
      repeats: i.repeats,
      assetName: ast?.name ?? null,
      assetCode: ast?.code ?? null,
      place: placeText(room.get(i.room_id ?? ast?.room_id ?? "")),
    };
  });
  return <InspectionsView rows={rows} today={todayIso(ctx.timeZone)} />;
}
