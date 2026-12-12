import { z } from "zod";
import { itemProblem } from "@/lib/procurement";
import { maxText, optionalDisplayDate } from "./common";

// A purchase request (FL1): the same rules in the form (React Hook Form) and
// in saveRequisition.

/** Which field an item's problem belongs to, from its message. */
function itemField(problem: string): "description" | "quantity" | "estUnitCost" {
  if (problem.startsWith("Enter how many")) return "quantity";
  if (problem.startsWith("Enter the cost")) return "estUnitCost";
  return "description";
}

const item = z
  .object({
    description: z.string(),
    specs: maxText(1000),
    quantity: z.string(),
    unit: maxText(20),
    estUnitCost: z.string(),
    itemType: z.enum(["asset", "consumable", "service"]).optional(),
    roomId: z.string().optional(),
  })
  .superRefine((it, ctx) => {
    const problem = itemProblem({ ...it, itemType: it.itemType });
    if (problem) ctx.addIssue({ code: "custom", path: [itemField(problem)], message: problem });
  });

export const requisitionFields = z
  .object({
    kind: z.enum(["goods", "service"], { error: "Choose goods or a service." }),
    title: z
      .string()
      .refine((v) => v.trim().length > 0, "Give it a short title.")
      .refine((v) => v.trim().length <= 160, "Keep the title under 160 characters."),
    justification: maxText(2000, "Keep the reason under 2,000 characters."),
    neededBy: optionalDisplayDate('Enter the "needed by" date as DD-MM-YYYY.'),
    items: z.array(item).min(1, "Add at least one item.").max(50, "Up to 50 items on one requisition."),
    urgent: z.boolean(),
    urgentBasis: z.union([z.enum(["critical_item", "dean_or_director"]), z.literal("")]),
    urgentImpact: maxText(1000, "Keep the impact under 1,000 characters."),
  })
  .superRefine((r, ctx) => {
    if (!r.urgent) return;
    if (!r.urgentBasis) ctx.addIssue({ code: "custom", path: ["urgentBasis"], message: "Choose why it is urgent." });
    if (!r.urgentImpact.trim()) ctx.addIssue({ code: "custom", path: ["urgentImpact"], message: "Say what happens if it isn't bought now." });
  });

export type RequisitionFields = z.infer<typeof requisitionFields>;
