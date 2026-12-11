import { z } from "zod";
import { MAX_ROWS, expandDates } from "@/lib/reservations";
import { displayDate, isoOf, maxText, optionalDisplayDate, requiredText } from "./common";

// Room bookings from the desk (Admins): the same rules in the dialog and in
// bookRoom; the database refuses clashes and past slots, all or nothing.

export const bookSchema = z
  .object({
    roomId: z.string().refine((v) => v.length > 0, "Choose the room."),
    purpose: requiredText("Say what the room is booked for.", 200),
    bookedFor: maxText(120, "Keep “Booked for” under 120 characters."),
    departmentId: z.string(),
    from: displayDate("Enter the date.", "Enter the date as DD-MM-YYYY."),
    to: optionalDisplayDate("Enter the last date as DD-MM-YYYY, or leave it empty for one day."),
    weekdays: z.array(z.number().int().min(0).max(6)),
    slots: z.array(z.number().int().min(0).max(23)).min(1, "Choose at least one hour."),
  })
  .superRefine((v, ctx) => {
    const from = isoOf(v.from);
    if (!from || (v.to.trim() && !isoOf(v.to))) return;
    const dates = expandDates(from, isoOf(v.to), new Set(v.weekdays));
    if ("error" in dates) ctx.addIssue({ code: "custom", path: ["to"], message: dates.error });
    else if (dates.length * v.slots.length > MAX_ROWS) {
      ctx.addIssue({ code: "custom", path: ["slots"], message: `That's ${dates.length * v.slots.length} slots; book up to ${MAX_ROWS} at a time.` });
    }
  });
export type BookValues = z.infer<typeof bookSchema>;

/** Cancel one slot or the rest of the booking, with the reason. */
export const cancelBookingSchema = z.object({
  reason: requiredText("Say why the booking is cancelled.", 300),
  whole: z.boolean(),
});
export type CancelBookingValues = z.infer<typeof cancelBookingSchema>;
