import { z } from "zod";
import { maxText, requiredText } from "./common";

// Places (Admins): campuses, buildings, rooms and room types. The same rules
// in the dialogs and in their actions; the database checks again.

export const campusSchema = z.object({
  name: requiredText("Enter the campus's name.", 80),
  address: maxText(300, "Keep the address under 300 characters."),
});
export type CampusValues = z.infer<typeof campusSchema>;

export const buildingSchema = z.object({
  name: requiredText("Enter the building's name.", 80),
  campusId: z.string().refine((v) => v.length > 0, "Choose the campus."),
  totalFloors: z.string().refine((v) => !v.trim() || (/^\d{1,3}$/.test(v.trim()) && Number(v) <= 200), "Enter the number of floors as a whole number (up to 200)."),
});
export type BuildingValues = z.infer<typeof buildingSchema>;

export const roomSchema = z.object({
  name: requiredText("Enter the room's name.", 80),
  buildingId: z.string().refine((v) => v.length > 0, "Choose the building."),
  roomTypeId: z.string(),
  floor: maxText(30, "Keep the floor under 30 characters."),
  areaSqft: z
    .string()
    .refine((v) => !v.trim() || (/^\d{1,8}(\.\d{1,2})?$/.test(v.replace(/,/g, "").trim()) && Number(v.replace(/,/g, "")) <= 99_999_999), "Enter the area in square feet, as a number."),
  status: z.enum(["available", "under_maintenance"], { error: "Choose the room's status." }),
  isReservable: z.boolean(),
});
export type RoomValues = z.infer<typeof roomSchema>;

export const roomTypeSchema = z.object({ name: requiredText("Enter the room type.", 60) });
export type RoomTypeValues = z.infer<typeof roomTypeSchema>;
