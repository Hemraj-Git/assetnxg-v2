import { z } from "zod";
import { PRIORITY_LABEL, SLA_PRIORITIES, type SlaPriority } from "@/lib/categories";

// The changes "Ask AssetNXG" may suggest (06 §C). A suggestion is stored as
// a proposed action with these details; the person sees a card, can edit the
// plain fields, and Confirm runs the same Server Action the normal screen
// uses. Shared by the tools (server), the confirm action and the card.

export type ActionKind = "service_request" | "work_order" | "assign_work_order" | "pm_schedule" | "requisition";

const id = z.uuid();
const ddmmyyyy = z.string().regex(/^\d{2}-\d{2}-\d{4}$/, "Enter the date as DD-MM-YYYY.");
const priority = z.enum(SLA_PRIORITIES as [SlaPriority, ...SlaPriority[]]);

export const PAYLOAD = {
  service_request: z.object({
    kind: z.enum(["maintenance", "housekeeping"]),
    roomId: id,
    roomLabel: z.string(),
    assetId: id.nullable(),
    assetLabel: z.string().nullable(),
    title: z.string().trim().max(160, "Keep the title under 160 characters."),
    description: z.string().trim().min(1, "Describe the problem.").max(2000, "Keep the description under 2,000 characters."),
    priority,
  }),
  work_order: z.object({
    kind: z.enum(["preventive", "corrective", "housekeeping"]),
    title: z.string().trim().min(1, "Give the job a short title.").max(160, "Keep the title under 160 characters."),
    assetId: id.nullable(),
    assetLabel: z.string().nullable(),
    roomId: id.nullable(),
    roomLabel: z.string().nullable(),
    priority,
    due: ddmmyyyy,
    assigneeId: id.nullable(),
    assigneeName: z.string().nullable(),
    issue: z.string().trim().max(2000, "Keep the description under 2,000 characters."),
    instructions: z.string().trim().max(2000, "Keep the instructions under 2,000 characters."),
  }),
  assign_work_order: z.object({
    workOrderId: id,
    workOrderLabel: z.string(),
    assigneeId: id,
    assigneeName: z.string(),
  }),
  pm_schedule: z.object({
    templateId: id,
    templateLabel: z.string(),
    assetIds: z.array(id).min(1).max(500),
    assetLabels: z.array(z.string()),
    firstDue: ddmmyyyy,
  }),
  requisition: z.object({
    title: z.string().trim().min(1, "Give it a short title.").max(160, "Keep the title under 160 characters."),
    justification: z.string().trim().max(2000, "Keep the reason under 2,000 characters."),
    neededBy: z.union([ddmmyyyy, z.literal("")]),
    items: z
      .array(
        z.object({
          description: z.string().trim().min(1).max(300),
          specs: z.string().trim().max(1000),
          quantity: z.string().regex(/^\d{1,9}(\.\d{1,3})?$/),
          unit: z.string().trim().min(1).max(20),
          estUnitCost: z.string().regex(/^(\d{1,12}(\.\d{1,2})?)?$/),
        }),
      )
      .min(1)
      .max(50),
  }),
} satisfies Record<ActionKind, z.ZodType>;

export type Payload<K extends ActionKind> = z.infer<(typeof PAYLOAD)[K]>;

export const ACTION_KINDS = Object.keys(PAYLOAD) as ActionKind[];
export const isActionKind = (k: string): k is ActionKind => (ACTION_KINDS as string[]).includes(k);

export const ACTION_TITLE: Record<ActionKind, string> = {
  service_request: "Raise a service request",
  work_order: "Add a work order",
  assign_work_order: "Assign a work order",
  pm_schedule: "Start a preventive schedule",
  requisition: "Draft a purchase request",
};

/** Which details the person may change on the card before confirming. */
export type EditableField = { key: string; label: string; type: "text" | "textarea" | "priority" | "date" };

export const EDITABLE: Record<ActionKind, EditableField[]> = {
  service_request: [
    { key: "title", label: "Title", type: "text" },
    { key: "description", label: "What's wrong", type: "textarea" },
    { key: "priority", label: "Priority", type: "priority" },
  ],
  work_order: [
    { key: "title", label: "Title", type: "text" },
    { key: "priority", label: "Priority", type: "priority" },
    { key: "due", label: "Due", type: "date" },
    { key: "issue", label: "The problem", type: "textarea" },
    { key: "instructions", label: "Instructions", type: "textarea" },
  ],
  assign_work_order: [],
  pm_schedule: [{ key: "firstDue", label: "First due", type: "date" }],
  requisition: [
    { key: "title", label: "What it's for", type: "text" },
    { key: "justification", label: "Why it's needed", type: "textarea" },
    { key: "neededBy", label: "Needed by", type: "date" },
  ],
};

/** The card's lines: what will be created or changed. */
export function actionLines(kind: ActionKind, payload: unknown): { label: string; value: string }[] {
  const parsed = PAYLOAD[kind].safeParse(payload);
  if (!parsed.success) return [];
  const p = parsed.data as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v : "—");
  const pr = (v: unknown) => PRIORITY_LABEL[v as SlaPriority] ?? "—";
  switch (kind) {
    case "service_request":
      return [
        { label: "Type", value: p.kind === "housekeeping" ? "Housekeeping" : "Maintenance" },
        { label: "Room", value: text(p.roomLabel) },
        { label: "Equipment", value: text(p.assetLabel) },
        { label: "Title", value: text(p.title) },
        { label: "What's wrong", value: text(p.description) },
        { label: "Priority", value: pr(p.priority) },
      ];
    case "work_order":
      return [
        { label: "Kind", value: String(p.kind).replace(/^./, (c) => c.toUpperCase()) },
        { label: "Title", value: text(p.title) },
        { label: "Asset", value: text(p.assetLabel) },
        { label: "Room", value: text(p.roomLabel) },
        { label: "Priority", value: pr(p.priority) },
        { label: "Due", value: text(p.due) },
        { label: "Assigned to", value: typeof p.assigneeName === "string" ? p.assigneeName : "Not yet" },
        { label: "The problem", value: text(p.issue) },
        { label: "Instructions", value: text(p.instructions) },
      ];
    case "assign_work_order":
      return [
        { label: "Work order", value: text(p.workOrderLabel) },
        { label: "Assign to", value: text(p.assigneeName) },
      ];
    case "pm_schedule": {
      const labels = (p.assetLabels as string[]) ?? [];
      return [
        { label: "Checklist", value: text(p.templateLabel) },
        { label: `Assets (${labels.length})`, value: labels.slice(0, 8).join(", ") + (labels.length > 8 ? `, and ${labels.length - 8} more` : "") },
        { label: "First due", value: text(p.firstDue) },
      ];
    }
    case "requisition": {
      const items = (p.items as { description: string; quantity: string; unit: string }[]) ?? [];
      return [
        { label: "What it's for", value: text(p.title) },
        { label: "Why", value: text(p.justification) },
        { label: "Needed by", value: text(p.neededBy) },
        { label: `Items (${items.length})`, value: items.map((i) => `${i.quantity} ${i.unit} ${i.description}`).join("; ") },
      ];
    }
  }
}

/** Apply the card's edits to the stored details (only the editable fields). */
export function applyEdits(kind: ActionKind, payload: unknown, edits: Record<string, string> | null): unknown {
  if (!edits || typeof payload !== "object" || payload === null) return payload;
  const next: Record<string, unknown> = { ...(payload as Record<string, unknown>) };
  for (const f of EDITABLE[kind]) {
    if (typeof edits[f.key] === "string") next[f.key] = edits[f.key].trim();
  }
  return next;
}
