"use server";

import { refresh } from "next/cache";
import { requireAdminModule } from "@/lib/auth";
import { parseDisplayDate, todayIso } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { firstIssue } from "@/lib/schemas/common";
import { bookSchema, cancelBookingSchema, type BookValues } from "@/lib/schemas/reservation";
import { TRY_AGAIN, fail, isId, ok, type ActionState } from "@/lib/form-actions";
import { expandDates } from "@/lib/reservations";
import { loadGroup } from "./data";

// Room bookings from the desk (Admins, Reservations module). The database
// numbers each slot, refuses clashes, past slots and rooms that can't be
// booked, and books the whole request or nothing.

export type { ActionState };

const GONE = "This booking was changed or removed meanwhile. Refresh the page.";

export async function bookRoom(input: BookValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("reservations");
  // The same rules as the dialog (src/lib/schemas/reservation.ts).
  const checked = bookSchema.safeParse(input);
  if (!checked.success) return fail(firstIssue(checked.error));
  const v = checked.data;
  const roomId = v.roomId;
  const departmentId = v.departmentId ? (isId(v.departmentId) ? v.departmentId : undefined) : null;
  if (!isId(roomId) || departmentId === undefined) return fail("Choose from the lists.");
  const purpose = v.purpose.trim();
  const bookedFor = v.bookedFor.trim();
  const from = parseDisplayDate(v.from.trim())!;
  const to = v.to.trim() ? parseDisplayDate(v.to.trim()) : null;
  const dates = expandDates(from, to, new Set(v.weekdays));
  if ("error" in dates) return fail(dates.error);
  const slots = [...new Set(v.slots)];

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
  const reasonChecked = cancelBookingSchema.safeParse({ reason: typeof reason === "string" ? reason : "", whole: Boolean(wholeBooking) });
  if (!reasonChecked.success) return fail(firstIssue(reasonChecked.error));
  const why = reasonChecked.data.reason.trim();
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
