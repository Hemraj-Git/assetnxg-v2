import { z } from "zod";
import { MAX_ASSET_FIELDS } from "@/lib/categories";
import { maxText, requiredText } from "./common";

// Categories and sub-categories (the Categories page, and the popups in the
// asset wizard, the spare form and "Add to inventory"): the same rules in
// the popups and in their actions; the database checks again.

/** A category's (or sub-category's) name and description. */
export const categorySchema = (what: "category" | "sub-category" = "category") =>
  z.object({
    name: requiredText(`Enter the ${what}'s name.`, 60),
    description: maxText(300, "Keep the description under 300 characters."),
  });
export type CategoryValues = z.infer<ReturnType<typeof categorySchema>>;

const field = z.object({
  key: z.string(),
  label: z.string(),
  type: z.enum(["text", "number", "date"]),
  unit: z.string().nullable(),
  required: z.boolean(),
});

/** A sub-category: also its default priority, extra fields and checklists. */
export const subCategorySchema = categorySchema("sub-category")
  .extend({
    slaPriority: z.string(),
    fields: z.array(field).max(MAX_ASSET_FIELDS, `Up to ${MAX_ASSET_FIELDS} fields.`),
    templateIds: z.array(z.string()),
  })
  .superRefine((v, ctx) => {
    const seen = new Map<string, number>();
    v.fields.forEach((f, i) => {
      const label = f.label.trim();
      if (!label) ctx.addIssue({ code: "custom", path: ["fields", i, "label"], message: "Give every field a name." });
      else if (label.length > 60) ctx.addIssue({ code: "custom", path: ["fields", i, "label"], message: "Keep field names under 60 characters." });
      else if (seen.has(label.toLowerCase())) ctx.addIssue({ code: "custom", path: ["fields", i, "label"], message: `Two fields are called “${label}”. Give each field its own name.` });
      else seen.set(label.toLowerCase(), i);
      if ((f.unit ?? "").trim().length > 20) ctx.addIssue({ code: "custom", path: ["fields", i, "unit"], message: "Keep units under 20 characters." });
    });
  });
export type SubCategoryValues = z.infer<typeof subCategorySchema>;
