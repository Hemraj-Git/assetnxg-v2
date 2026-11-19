import "server-only";

import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type FieldRoom = {
  kind: "room";
  id: string;
  code: string;
  name: string;
  building: string;
  floor: string | null;
  type: string | null;
  area: number | null;
  status: "available" | "under_maintenance";
  /** Who else is in now (named to staff only). */
  occupants: string[];
  mine: { since: string; purpose: string } | null;
  lastUse: { name: string; at: string } | null;
  assets: { id: string; code: string; name: string }[];
};

export type FieldAsset = {
  kind: "asset";
  id: string;
  code: string;
  name: string;
  status: "operational" | "under_maintenance" | "in_storage" | "retired";
  model: string | null;
  serial: string | null;
  priority: "critical" | "high" | "medium" | "low" | null;
  room: { id: string; code: string; name: string; building: string };
};

/** A room or asset by QR key, id or number, as the scan screens show it
 *  (field_place: any member of the client, guests too). */
export async function loadPlace(supabase: Supabase, orgId: string, kind: "room" | "asset", ref: string): Promise<FieldRoom | FieldAsset | null> {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(ref)) return null;
  const { data, error } = await supabase.rpc("field_place", { p_org: orgId, p_kind: kind, p_ref: ref });
  if (error || !data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.kind === "asset") return d as unknown as FieldAsset;
  return { ...(d as unknown as FieldRoom), lastUse: (d.last_use as FieldRoom["lastUse"]) ?? null };
}
