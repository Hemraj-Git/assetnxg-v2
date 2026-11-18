"use server";

import { refresh } from "next/cache";
import { requireAdminModule } from "@/lib/auth";
import { parseDisplayDate, todayIso } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, fail, isId, ok, optionalId, text, type ActionState } from "@/lib/form-actions";
import { MAX_ROWS, expandDates } from "@/lib/reservations";
import { loadGroup } from "./data";

// Room bookings from the desk (Admins, Reservations module). The database
// numbers each slot, refuses clashes, past slots and rooms that can't be
// booked, and books the whole request or nothing.

export type { ActionState };

const GONE = "This booking was changed or removed meanwhile. Refresh the page.";

export async function bookRoom(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("reservations");
  const roomId = optionalId(formData, "room_id");
  const departmentId = optionalId(formData, "department_id");
  if (roomId === undefined || departmentId === undefined) return fail("Choose from the lists.");
  if (!roomId) return fail("Choose the room.");
  const purpose = text(formData, "purpose");
  if (!purpose) return fail("Say what the room is booked for.");
  if (purpose.length > 200) return fail("Keep the purpose under 200 characters.");
  const bookedFor = text(formData, "booked_for");
  if (bookedFor.length > 120) return fail("Keep “Booked for” under 120 characters.");

  const from = parseDisplayDate(text(formData, "from"));
  if (!from) return fail("Enter the date as DD-MM-YYYY.");
  const toRaw = text(formData, "to");
  const to = toRaw ? parseDisplayDate(toRaw) : null;
  if (toRaw && !to) return fail("Enter the last date as DD-MM-YYYY, or leave it empty for one day.");
  const weekdays = new Set(formData.getAll("weekday").map((v) => Number(v)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6));
  const dates = expandDates(from, to, weekdays);
  if ("error" in dates) return fail(dates.error);

  const slots = [...new Set(formData.getAll("slot").map((v) => Number(v)))].filter((n) => Number.isInteger(n) && n >= 0 && n <= 23);
  if (slots.length === 0) return fail("Choose at least one hour.");
  if (dates.length * slots.length > MAX_ROWS) {
    return fail(`That's ${dates.length * slots.length} slots; book up to ${MAX_ROWS} at a time.`);
  }

  const groupId = crypto.randomUUID();
  const rows = dates.flatMap((d) =>
    slots.map((h) => ({
      organization_id: ctx.brand.id,
      room_id: roomId,
      booked_on: d,
      slot_hour: h,
      purpose,
      booked_for: bookedFor || null,
      department_id: departmentId,
      group_id: groupId,
    })),
  );
  const { data, error } = await supabase.from("reservations").insert(rows).select("code");
  // A clash anywhere refuses the whole booking; the reason names the slot.
  if (error) {
    const clash = error.code === "23505" && error.message.includes("already booked") ? error.message : "One of those slots was just booked by someone else. Refresh and try again.";
    return fail(plainDbError(error, TRY_AGAIN, clash));
  }
  refresh();
  const n = data?.length ?? rows.length;
  return ok(n === 1 ? `${data?.[0]?.code ?? "Booking"} confirmed.` : `${n} slots booked (${dates.length} ${dates.length === 1 ? "day" : "days"}).`);
}

/** Cancel one slot, or every slot of the booking still to come. */
export async function cancelBooking(id: string, reason: string, wholeBooking: boolean): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("reservations");
  if (!isId(id)) return fail(TRY_AGAIN);
  const why = typeof reason === "string" ? reason.trim() : "";
  if (!why) return fail("Say why the booking is cancelled.");
  if (why.length > 300) return fail("Keep the reason under 300 characters.");
  let query = supabase.from("reservations").update({ status: "cancelled", cancel_reason: why }).eq("organization_id", ctx.brand.id).eq("status", "confirmed");
  if (wholeBooking) {
    const one = await supabase.from("reservations").select("group_id").eq("id", id).eq("organization_id", ctx.brand.id).maybeSingle();
    if (!one.data) return fail(GONE);
    query = query.eq("group_id", one.data.group_id).gte("booked_on", todayIso(ctx.timeZone));
  } else {
    query = query.eq("id", id);
  }
  const { data, error } = await query.select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok(data.length === 1 ? "Booking cancelled." : `${data.length} slots cancelled.`);
}

/** Remove a booking from the record (05 gap 5): one slot or the whole booking. */
export async function deleteBooking(id: string, wholeBooking: boolean): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("reservations");
  if (!isId(id)) return fail(TRY_AGAIN);
  let query = supabase.from("reservations").delete().eq("organization_id", ctx.brand.id);
  if (wholeBooking) {
    const one = await supabase.from("reservations").select("group_id").eq("id", id).eq("organization_id", ctx.brand.id).maybeSingle();
    if (!one.data) return fail(GONE);
    query = query.eq("group_id", one.data.group_id);
  } else {
    query = query.eq("id", id);
  }
  const { data, error } = await query.select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok(data.length === 1 ? "Booking deleted." : `${data.length} slots deleted.`);
}

/** The slots of one booking, for its drawer. */
export async function bookingSlots(groupId: string) {
  const { ctx, supabase } = await requireAdminModule("reservations");
  if (!isId(groupId)) return [];
  return loadGroup(supabase, ctx.brand.id, groupId);
}
