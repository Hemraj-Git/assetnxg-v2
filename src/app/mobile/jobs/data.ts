import "server-only";

import { daysBetween, todayIso } from "@/lib/dates";
import type { createClient } from "@/lib/supabase/server";
import type { RepeatInterval } from "@/lib/templates";
import type { WorkKind, WorkStatus } from "@/lib/work-orders";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type FieldJobRow = {
  id: string;
  code: string | null;
  kind: WorkKind;
  title: string;
  status: WorkStatus;
  priority: "critical" | "high" | "medium" | "low";
  dueOn: string;
  repeats: RepeatInterval | null;
  completedAt: string | null;
  completedOn: string | null;
  assetName: string | null;
  assetCode: string | null;
  place: string;
  withVendor: boolean;
  /** An outside repair still out: its words, and whether it is late. */
  repair: { label: string; overdue: boolean } | null;
};

async function places(supabase: Supabase, roomIds: string[]) {
  if (!roomIds.length) return new Map<string, { name: string; code: string; building: string; floor: string | null }>();
  const r = await supabase.from("rooms").select("id, name, code, floor, building_id").in("id", roomIds);
  const bIds = [...new Set((r.data ?? []).map((x) => x.building_id))];
  const b = bIds.length ? await supabase.from("buildings").select("id, name").in("id", bIds) : { data: [] };
  const building = new Map((b.data ?? []).map((x) => [x.id, x.name]));
  return new Map((r.data ?? []).map((x) => [x.id, { name: x.name, code: x.code, building: building.get(x.building_id) ?? "", floor: x.floor }]));
}

export const placeText = (p: { name: string; code: string; building: string } | undefined) =>
  p ? `${p.name} (${p.code})${p.building ? ` · ${p.building}` : ""}` : "";

/** My jobs (RLS shows an assignee their own): maintenance for Tasks,
 *  housekeeping for Cleaning. Open ones, and the last 30 days finished. */
export async function loadMyJobs(supabase: Supabase, orgId: string, userId: string, tab: "tasks" | "cleaning", timeZone: string): Promise<FieldJobRow[]> {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  let q = supabase
    .from("work_orders")
    .select("id, code, kind, title, status, priority, due_on, repeats, completed_at, asset_id, room_id, done_by")
    .eq("organization_id", orgId)
    .eq("assigned_to", userId)
    .or(`status.in.(scheduled,in_progress),completed_at.gte.${since}`);
  q = tab === "cleaning" ? q.eq("kind", "housekeeping") : q.neq("kind", "housekeeping");
  const { data, error } = await q.limit(500);
  if (error) throw new Error(`Could not load your jobs: ${error.message}`);
  const jobs = data ?? [];
  const assetIds = [...new Set(jobs.map((j) => j.asset_id).filter((x): x is string => Boolean(x)))];
  const [a, repairs] = await Promise.all([
    assetIds.length ? supabase.from("assets").select("id, name, code, room_id").in("id", assetIds) : Promise.resolve({ data: [] }),
    tab === "tasks" && jobs.length
      ? supabase.from("outside_repairs").select("work_order_id, expected_back_on").eq("organization_id", orgId).eq("status", "out").in("work_order_id", jobs.map((j) => j.id))
      : Promise.resolve({ data: [] }),
  ]);
  const asset = new Map((a.data ?? []).map((x) => [x.id, x]));
  const where = await places(supabase, [...new Set(jobs.map((j) => j.room_id ?? (j.asset_id ? asset.get(j.asset_id)?.room_id : null)).filter((x): x is string => Boolean(x)))]);
  const today = todayIso(timeZone);
  const out = new Map<string, { label: string; overdue: boolean }>();
  for (const r of repairs.data ?? []) {
    const late = daysBetween(today, r.expected_back_on) < 0;
    out.set(r.work_order_id, { label: "Sent for outside repair", overdue: late || out.get(r.work_order_id)?.overdue === true });
  }
  return jobs.map((j) => {
    const ast = j.asset_id ? asset.get(j.asset_id) : undefined;
    return {
      id: j.id,
      code: j.code,
      kind: j.kind,
      title: j.title,
      status: j.status,
      priority: j.priority,
      dueOn: j.due_on,
      repeats: j.repeats,
      completedAt: j.completed_at,
      completedOn: j.completed_at ? todayIso(timeZone, new Date(j.completed_at)) : null,
      assetName: ast?.name ?? null,
      assetCode: ast?.code ?? null,
      place: placeText(where.get(j.room_id ?? ast?.room_id ?? "")),
      withVendor: j.done_by === "vendor",
      repair: out.get(j.id) ?? null,
    };
  });
}
