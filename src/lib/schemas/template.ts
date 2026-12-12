import { z } from "zod";
import { MAX_ITEMS, REPEATS, RESPONSES } from "@/lib/templates";
import { maxText, requiredText } from "./common";

// Checklist templates (canvas "Checklist templates" editor): the same rules
// in the editor and in saveTemplate / createTemplateInline; the database
// checks the items again.

const item = z
  .object({
    key: z.string(),
    text: z.string(),
    instructions: z.string().nullable(),
    response: z.enum(RESPONSES as readonly [string, ...string[]]),
    unit: z.string().nullable(),
    mandatory: z.boolean(),
    photo_required: z.boolean(),
    /** The editor's "Add instructions" toggle (not saved). */
    showInstructions: z.boolean().optional(),
  })
  .superRefine((it, ctx) => {
    if (!it.text.trim()) ctx.addIssue({ code: "custom", path: ["text"], message: "Give every item its wording." });
    else if (it.text.trim().length > 200) ctx.addIssue({ code: "custom", path: ["text"], message: "Keep each item under 200 characters." });
    if ((it.instructions ?? "").trim().length > 500) ctx.addIssue({ code: "custom", path: ["instructions"], message: "Keep instructions under 500 characters." });
    if ((it.unit ?? "").trim().length > 20) ctx.addIssue({ code: "custom", path: ["unit"], message: "Keep units under 20 characters." });
  });

export const templateSchema = z.object({
  title: requiredText("Enter the template's title.", 120),
  description: maxText(300, "Keep the description under 300 characters."),
  repeats: z.enum(REPEATS as readonly [string, ...string[]], { error: "Choose how often it repeats." }),
  items: z.array(item).min(1, "Add at least one checklist item.").max(MAX_ITEMS, `Up to ${MAX_ITEMS} items.`),
});
export type TemplateFormValues = z.infer<typeof templateSchema>;
