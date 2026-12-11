import "server-only";

import { buildRoomsInUse, type BuildingRow, type RoomRow, type RoomsInUseData } from "@/lib/rooms-in-use";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Who is checked in where now. Pass `places` when the caller already has the
 *  client's rooms and buildings (the dashboard does), to skip reading them. */
export async function loadRoomsInUse(
  supabase: Supabase,
  orgId: string,
  places?: { rooms: readonly RoomRow[]; buildings: readonly BuildingRow[] },
): Promise<RoomsInUseData> {
  const none = Promise.resolve({ data: null, error: null });
  const [rooms, buildings, inside] = await Promise.all([
    places ? none : supabase.from("rooms").select("id, code, name, building_id").eq("organization_id", orgId),
    places ? none : supabase.from("buildings").select("id, name").eq("organization_id", orgId),
    supabase
      .from("room_access_logs")
      .select("room_id, user_name, user_role, checked_in_at")
      .eq("organization_id", orgId)
      .is("checked_out_at", null)
      .order("checked_in_at"),
  ]);
  const failed = rooms.error ?? buildings.error ?? inside.error;
  if (failed) throw new Error(`Could not load who is checked in: ${failed.message}`);
  return buildRoomsInUse(places?.rooms ?? rooms.data ?? [], places?.buildings ?? buildings.data ?? [], inside.data ?? []);
}
