import { z } from "zod";
import type { AssetField } from "@/lib/categories";
import { parseStockInput } from "@/lib/spares";
import { endsBefore, maxText, optionalDisplayDate, requiredText } from "./common";
import { specProblem } from "./asset";

// Add / edit a spare (02 "Add spare"): the same rules in the form and in
// saveSpare; the database checks again (and the specifications).

const whole = (message: string) => z.string().refine((v) => !v.trim() || (/^\d{1,7}$/.test(v.replace(/,/g, "").trim()) && Number(v.replace(/,/g, "")) <= 1_000_000), message);

/** The sub-category's fields, or a getter read when the form is checked. */
export const spareSchema = (specFields: readonly AssetField[] | (() => readonly AssetField[])) =>
  z
    .object({
      name: requiredText("Enter the spare's name.", 120),
      categoryId: z.string(),
      subId: z.string().refine((v) => v.length > 0, "Choose a sub-category. It decides the specifications."),
      manufacturer: maxText(80, "Keep the manufacturer under 80 characters."),
      model: maxText(80, "Keep the model under 80 characters."),
      partNo: maxText(80, "Keep the part number under 80 characters."),
      serialNo: maxText(80, "Keep the serial number under 80 characters."),
      /** New spares only: the opening stock. */
      quantity: whole("Enter the stock in hand as a whole number."),
      minStock: whole("Enter the minimum stock as a whole number."),
      unitCost: z
        .string()
        .refine((v) => !v.trim() || (/^\d{1,12}(\.\d{1,2})?$/.test(v.replace(/,/g, "").trim())), "Enter the unit cost as a number, without the currency sign."),
      buildingId: z.string(),
      roomId: z.string(),
      storageNote: maxText(120, "Keep the shelf or bin under 120 characters."),
      handlingNote: maxText(500, "Keep the handling note under 500 characters."),
      vendorId: z.string(),
      purchaseDate: optionalDisplayDate("Enter the purchase date as DD-MM-YYYY."),
      warrantyTill: optionalDisplayDate("Enter the warranty end date as DD-MM-YYYY."),
      notes: maxText(1000, "Keep the note under 1,000 characters."),
      specs: z.record(z.string(), z.string()),
    })
    .superRefine((v, ctx) => {
      if (endsBefore(v.purchaseDate, v.warrantyTill)) ctx.addIssue({ code: "custom", path: ["warrantyTill"], message: "The warranty can't end before the purchase date." });
      for (const f of typeof specFields === "function" ? specFields() : specFields) {
        const p = specProblem(f, v.specs[f.key]);
        if (p) ctx.addIssue({ code: "custom", path: ["specs", f.key], message: p });
      }
    });
export type SpareValues = z.infer<ReturnType<typeof spareSchema>>;

/** Adjust stock: received, taken out, or the count corrected. */
export const stockSchema = z
  .object({
    action: z.enum(["received", "issued", "adjusted"], { error: "Choose what happened." }),
    quantity: z.string(),
    note: maxText(200, "Keep the note under 200 characters."),
  })
  .superRefine((v, ctx) => {
    const r = parseStockInput(v.action, v.quantity);
    if ("error" in r) ctx.addIssue({ code: "custom", path: ["quantity"], message: r.error });
  });
export type StockValues = z.infer<typeof stockSchema>;

/** Deploy one unit as an asset: its name, where it goes, serial, installed on. */
export const deploySchema = z.object({
  name: requiredText("Enter the asset's name.", 120),
  buildingId: z.string(),
  roomId: z.string().refine((v) => v.length > 0, "Choose the room or area where the asset goes."),
  serialNo: maxText(80, "Keep the serial number under 80 characters."),
  installationDate: optionalDisplayDate("Enter the installation date as DD-MM-YYYY."),
});
export type DeployValues = z.infer<typeof deploySchema>;
