"use server";

import { refresh } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, fail, isId, ok, type ActionState } from "@/lib/form-actions";
import { moduleEnabled } from "@/lib/modules";
import { firstIssue } from "@/lib/schemas/common";
import {
  buildingSchema,
  campusSchema,
  roomSchema,
  roomTypeSchema,
  type BuildingValues,
  type CampusValues,
  type RoomTypeValues,
  type RoomValues,
} from "@/lib/schemas/location";

// Locations (Admins only): campuses, buildings, rooms, room types. Each
// action re-checks the Admin (requireAdmin); the database checks again (RLS,
// same-client links, delete guards), numbers the record and logs the change.

export type { ActionState };

const GONE = "This was changed or removed meanwhile. Refresh the page.";


// ───────────── Campuses ─────────────

export async function saveCampus(id: string | null, input: CampusValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (id !== null && !isId(id)) return fail(TRY_AGAIN);

  // The same rules as the dialog (src/lib/schemas/location.ts).
  const parsed = campusSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const campusName = parsed.data.name.trim();
  const values = { name: campusName, address: parsed.data.address.trim() || null };
  const duplicate = `There is already a campus called “${campusName}”.`;

  if (id === null) {
    const { error } = await supabase.from("campuses").insert({ ...values, organization_id: ctx.brand.id });
    if (error) return fail(plainDbError(error, TRY_AGAIN, duplicate));
    refresh();
    return ok(`${campusName} added.`);
  }
  const { data, error } = await supabase
    .from("campuses")
    .update(values)
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN, duplicate));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok("Saved.");
}

// ───────────── Buildings ─────────────

export async function saveBuilding(id: string | null, input: BuildingValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (id !== null && !isId(id)) return fail(TRY_AGAIN);

  // The same rules as the dialog (src/lib/schemas/location.ts).
  const parsed = buildingSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const buildingName = parsed.data.name.trim();
  const campusId = parsed.data.campusId;
  if (!isId(campusId)) return fail("Choose the campus.");
  const floors = parsed.data.totalFloors.trim() ? Number(parsed.data.totalFloors.trim()) : null;

  const values = { name: buildingName, campus_id: campusId, total_floors: floors };
  const duplicate = `This campus already has a building called “${buildingName}”.`;

  if (id === null) {
    const { error } = await supabase.from("buildings").insert({ ...values, organization_id: ctx.brand.id });
    if (error) return fail(plainDbError(error, TRY_AGAIN, duplicate));
    refresh();
    return ok(`${buildingName} added.`);
  }
  const { data, error } = await supabase
    .from("buildings")
    .update(values)
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN, duplicate));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok("Saved.");
}

// ───────────── Rooms ─────────────

/** A new room also comes back to the screen that added it (the asset wizard
 *  selects it at once). */
export type SavedRoom = ActionState & { id?: string; code?: string; name?: string; buildingId?: string };

export async function saveRoom(id: string | null, input: RoomValues): Promise<SavedRoom> {
  const { ctx, supabase } = await requireAdmin();
  if (id !== null && !isId(id)) return fail(TRY_AGAIN);

  // The same rules as the dialog (src/lib/schemas/location.ts).
  const parsed = roomSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const roomName = parsed.data.name.trim();
  const buildingId = parsed.data.buildingId;
  if (!isId(buildingId)) return fail("Choose the building.");
  const roomTypeId = parsed.data.roomTypeId ? (isId(parsed.data.roomTypeId) ? parsed.data.roomTypeId : undefined) : null;
  if (roomTypeId === undefined) return fail("Choose a room type from the list.");
  const floor = parsed.data.floor.trim();
  const area = parsed.data.areaSqft.trim() ? Number(parsed.data.areaSqft.replace(/,/g, "").trim()) : null;
  const status = parsed.data.status;

  const values = {
    name: roomName,
    building_id: buildingId,
    room_type_id: roomTypeId,
    floor: floor || null,
    area_sqft: area,
    status,
    // Only shown (and changed) when the client has room bookings.
    ...(moduleEnabled("reservations", ctx.modules) ? { is_reservable: parsed.data.isReservable } : {}),
  };

  if (id === null) {
    const { data, error } = await supabase
      .from("rooms")
      .insert({ ...values, organization_id: ctx.brand.id })
      .select("id, code")
      .single();
    if (error) return fail(plainDbError(error, TRY_AGAIN));
    refresh();
    return { ...ok(`${roomName} added as ${data.code}.`), id: data.id, code: data.code, name: roomName, buildingId };
  }
  const { data, error } = await supabase
    .from("rooms")
    .update(values)
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok("Saved.");
}

// ───────────── Room types ─────────────

export async function saveRoomType(id: string | null, input: RoomTypeValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (id !== null && !isId(id)) return fail(TRY_AGAIN);

  // The same rules as the form (src/lib/schemas/location.ts).
  const parsed = roomTypeSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const typeName = parsed.data.name.trim();
  const duplicate = `“${typeName}” is already in the list.`;

  if (id === null) {
    const { error } = await supabase.from("room_types").insert({ name: typeName, organization_id: ctx.brand.id });
    if (error) return fail(plainDbError(error, TRY_AGAIN, duplicate));
    refresh();
    return ok(`${typeName} added.`);
  }
  const { data, error } = await supabase
    .from("room_types")
    .update({ name: typeName })
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN, duplicate));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok("Saved.");
}

// ───────────── Delete (refused while something depends on it) ─────────────

const TABLES = {
  campus: { table: "campuses", done: "Campus deleted." },
  building: { table: "buildings", done: "Building deleted." },
  room: { table: "rooms", done: "Room deleted." },
  roomType: { table: "room_types", done: "Room type removed." },
} as const;

export async function deleteLocation(kind: keyof typeof TABLES, id: string): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  const target = TABLES[kind];
  if (!target || !isId(id)) return fail(TRY_AGAIN);

  const { data, error } = await supabase
    .from(target.table)
    .delete()
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok(target.done);
}
