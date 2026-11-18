import "server-only";

import type { QrKind } from "@/lib/qr";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** One label: what it says, where it is, and its secret key. */
export type LabelItem = { id: string; code: string; name: string; place: string; key: string };

/** A row of the "choose labels" list. */
export type QrChoice = {
  id: string;
  code: string;
  name: string;
  place: string;
  buildingId: string;
  categoryId: string;
  lastPrintedAt: string | null;
};

const byCode = (a: { code: string }, b: { code: string }) => a.code.localeCompare(b.code, "en", { numeric: true });

async function places(supabase: Supabase, orgId: string) {
  const [r, b, c] = await Promise.all([
    supabase.from("rooms").select("id, code, name, building_id").eq("organization_id", orgId),
    supabase.from("buildings").select("id, name, campus_id").eq("organization_id", orgId),
    supabase.from("campuses").select("id, name").eq("organization_id", orgId),
  ]);
  const failed = r.error ?? b.error ?? c.error;
  if (failed) throw new Error(`Could not load locations: ${failed.message}`);
  return {
    room: new Map((r.data ?? []).map((x) => [x.id, x])),
    building: new Map((b.data ?? []).map((x) => [x.id, x])),
    campus: new Map((c.data ?? []).map((x) => [x.id, x])),
  };
}

/** Rooms or assets that can get labels (this client's, RLS-limited). */
export async function loadQrChoices(supabase: Supabase, orgId: string, kind: QrKind): Promise<QrChoice[]> {
  const p = await places(supabase, orgId);
  if (kind === "room") {
    const { data, error } = await supabase
      .from("rooms")
      .select("id, code, name, building_id, last_printed_at")
      .eq("organization_id", orgId);
    if (error || !data) throw new Error(`Could not load rooms: ${error?.message ?? "no data"}`);
    return data
      .map((x) => {
        const b = p.building.get(x.building_id);
        const c = b ? p.campus.get(b.campus_id) : undefined;
        return {
          id: x.id,
          code: x.code,
          name: x.name,
          place: [b?.name, c?.name].filter(Boolean).join(" · "),
          buildingId: x.building_id,
          categoryId: "",
          lastPrintedAt: x.last_printed_at,
        };
      })
      .sort(byCode);
  }

  const [a, s] = await Promise.all([
    supabase.from("assets").select("id, code, name, room_id, sub_category_id, status, last_printed_at").eq("organization_id", orgId),
    supabase.from("sub_categories").select("id, category_id").eq("organization_id", orgId),
  ]);
  if (a.error || !a.data) throw new Error(`Could not load assets: ${a.error?.message ?? "no data"}`);
  const category = new Map((s.data ?? []).map((x) => [x.id, x.category_id]));
  return a.data
    .filter((x) => x.status !== "retired")
    .map((x) => {
      const r = p.room.get(x.room_id);
      const b = r ? p.building.get(r.building_id) : undefined;
      return {
        id: x.id,
        code: x.code,
        name: x.name,
        place: [r?.name, b?.name].filter(Boolean).join(" · "),
        buildingId: r?.building_id ?? "",
        categoryId: category.get(x.sub_category_id) ?? "",
        lastPrintedAt: x.last_printed_at,
      };
    })
    .sort(byCode);
}

/** The labels to print, by number (ROM-0001 / AST-0001), in number order. */
export async function loadLabels(supabase: Supabase, orgId: string, kind: QrKind, codes: string[]): Promise<LabelItem[]> {
  if (codes.length === 0) return [];
  const p = await places(supabase, orgId);
  if (kind === "room") {
    const { data, error } = await supabase
      .from("rooms")
      .select("id, code, name, building_id, qr_key")
      .eq("organization_id", orgId)
      .in("code", codes);
    if (error || !data) throw new Error(`Could not load rooms: ${error?.message ?? "no data"}`);
    return data
      .map((x) => {
        const b = p.building.get(x.building_id);
        const c = b ? p.campus.get(b.campus_id) : undefined;
        return { id: x.id, code: x.code, name: x.name, place: [b?.name, c?.name].filter(Boolean).join(" · "), key: x.qr_key };
      })
      .sort(byCode);
  }
  const { data, error } = await supabase
    .from("assets")
    .select("id, code, name, room_id, qr_key")
    .eq("organization_id", orgId)
    .in("code", codes);
  if (error || !data) throw new Error(`Could not load assets: ${error?.message ?? "no data"}`);
  return data
    .map((x) => {
      const r = p.room.get(x.room_id);
      const b = r ? p.building.get(r.building_id) : undefined;
      return { id: x.id, code: x.code, name: x.name, place: [r?.name, b?.name].filter(Boolean).join(" · "), key: x.qr_key };
    })
    .sort(byCode);
}
