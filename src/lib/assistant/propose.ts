import "server-only";

import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { loadAssignees } from "@/app/admin/work-orders/data";
import { formatDate, parseDisplayDate } from "@/lib/dates";
import type { Json } from "@/lib/supabase/database.types";
import { ACTION_TITLE, PAYLOAD, type ActionKind } from "./catalog";
import type { ToolContext } from "./tools";

// Write tools for "Ask AssetNXG" (06 §C) that never write: each looks up what
// the person named (with their own session), checks the details, stores a
// proposed action and shows it as a card. Nothing happens until the person
// presses Confirm, which runs the normal screen's Server Action.

export type ProposedAction = { id: string; kind: ActionKind; summary: string; payload: unknown; status: "proposed" };

export type ProposeContext = ToolContext & {
  conversationId: string;
  isAdmin: boolean;
  /** Sends the card to the chat as soon as it is stored. */
  onProposal: (action: ProposedAction) => void;
};

export const PROPOSE_LABEL: Record<string, string> = {
  propose_service_request: "Preparing a service request",
  propose_work_order: "Preparing a work order",
  propose_assignment: "Preparing the assignment",
  propose_pm_schedule: "Preparing a preventive schedule",
  propose_requisition: "Preparing a purchase request",
};

const out = (data: unknown) => JSON.stringify(data);
const clean = (q: string) => q.replace(/[^\p{L}\p{N}\s\-./#]/gu, " ").trim().slice(0, 80);
const ADMINS_ONLY = out({ notAllowed: "Only Admins do this on the desk. Say so, and suggest who to ask." });

/** DD-MM-YYYY from DD-MM-YYYY or YYYY-MM-DD; null when it isn't a date. */
function displayDate(input: string): string | null {
  const s = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return parseDisplayDate(formatDate(s)) ? formatDate(s) : null;
  return parseDisplayDate(s) ? s : null;
}

const PROPOSED_NOTE =
  "Shown to the person as a card with Confirm, Edit and Cancel. Nothing is done until they press Confirm: don't say it is done, and don't propose it again.";

export function proposalTools(ctx: ProposeContext) {
  const { supabase, orgId } = ctx;

  async function store<K extends ActionKind>(kind: K, payload: unknown, summary: string) {
    const parsed = PAYLOAD[kind].safeParse(payload);
    if (!parsed.success) return out({ problem: parsed.error.issues[0]?.message ?? "Some details are missing." });
    const { data, error } = await supabase
      .from("assistant_actions")
      .insert({ organization_id: orgId, conversation_id: ctx.conversationId, kind, summary: summary.slice(0, 300), payload: parsed.data as Json })
      .select("id")
      .single();
    if (error || !data) return out({ problem: "Couldn't prepare it. Try again." });
    ctx.onProposal({ id: data.id, kind, summary, payload: parsed.data, status: "proposed" });
    return out({ proposed: ACTION_TITLE[kind], summary, note: PROPOSED_NOTE });
  }

  async function findRoom(q: string) {
    const s = clean(q);
    if (!s) return { error: "Say which room." } as const;
    const { data } = await supabase.from("rooms").select("id, code, name, building_id").eq("organization_id", orgId).or(`code.ilike.${s},name.ilike.%${s}%`).limit(6);
    const rooms = data ?? [];
    const exact = rooms.filter((r) => r.code.toLowerCase() === s.toLowerCase() || r.name.toLowerCase() === s.toLowerCase());
    const pick = exact.length === 1 ? exact : rooms;
    if (pick.length === 0) return { error: `No room matches "${q}".` } as const;
    const bIds = [...new Set(pick.map((r) => r.building_id))];
    const { data: blds } = await supabase.from("buildings").select("id, name").in("id", bIds);
    const b = new Map((blds ?? []).map((x) => [x.id, x.name]));
    const label = (r: (typeof pick)[number]) => [r.name, b.get(r.building_id)].filter(Boolean).join(", ");
    if (pick.length > 1) return { error: `Several rooms match "${q}": ${pick.map((r) => `${r.code} (${label(r)})`).join("; ")}. Ask which one.` } as const;
    return { id: pick[0].id, label: `${label(pick[0])} (${pick[0].code})` } as const;
  }

  async function findAsset(code: string) {
    const { data } = await supabase.from("assets").select("id, code, name, room_id, status").eq("organization_id", orgId).ilike("code", clean(code)).maybeSingle();
    if (!data) return { error: `No asset numbered ${code}. Use find_records to look it up by name.` } as const;
    return { id: data.id, label: `${data.code} · ${data.name}`, roomId: data.room_id, status: data.status } as const;
  }

  async function findPerson(name: string) {
    const needle = name.trim().toLowerCase();
    const people = (await loadAssignees(supabase, orgId)).filter((p) => p.name.toLowerCase().includes(needle));
    const ready = people.filter((p) => p.canSignIn);
    if (people.length === 0) return { error: `Nobody called "${name}" can be given work.` } as const;
    if (ready.length === 0) return { error: `${people.map((p) => p.name).join(", ")} hasn't signed in yet, so can't be given work.` } as const;
    const exact = ready.filter((p) => p.name.toLowerCase() === needle);
    const pick = exact.length === 1 ? exact : ready;
    if (pick.length > 1) return { error: `Several people match "${name}": ${pick.slice(0, 6).map((p) => p.name).join(", ")}. Ask which one.` } as const;
    return { id: pick[0].id, name: pick[0].name } as const;
  }

  const priority = z.enum(["critical", "high", "medium", "low"]);

  const serviceRequest = betaZodTool({
    name: "propose_service_request",
    description:
      "Suggest raising a service request (a complaint) on someone's behalf, for the person to confirm. Needs the room; the equipment (asset number) if it is about one. Admins only.",
    inputSchema: z.object({
      kind: z.enum(["maintenance", "housekeeping"]),
      room: z.string().min(1).max(80).describe("Room number or name"),
      asset_code: z.string().max(40).optional(),
      title: z.string().max(160).optional(),
      description: z.string().min(1).max(2000),
      priority: priority.optional(),
    }),
    eager_input_streaming: true,
    run: async (i) => {
      if (!ctx.isAdmin) return ADMINS_ONLY;
      if (!ctx.modules.includes(i.kind)) return out({ notAllowed: `${i.kind === "housekeeping" ? "Housekeeping" : "Maintenance"} isn't switched on.` });
      const room = await findRoom(i.room);
      if ("error" in room) return out({ problem: room.error });
      const asset = i.asset_code ? await findAsset(i.asset_code) : null;
      if (asset && "error" in asset) return out({ problem: asset.error });
      return store(
        "service_request",
        { kind: i.kind, roomId: room.id, roomLabel: room.label, assetId: asset?.id ?? null, assetLabel: asset?.label ?? null, title: i.title ?? "", description: i.description, priority: i.priority ?? "medium" },
        `Raise a ${i.kind} request in ${room.label}${asset ? ` for ${asset.label}` : ""}: ${i.title || i.description.slice(0, 80)}`,
      );
    },
  });

  const workOrder = betaZodTool({
    name: "propose_work_order",
    description:
      "Suggest adding a work order (job), optionally assigned to someone, for the person to confirm. Corrective or preventive: an asset or a room; housekeeping: a room. Admins only.",
    inputSchema: z.object({
      kind: z.enum(["preventive", "corrective", "housekeeping"]),
      title: z.string().min(1).max(160),
      asset_code: z.string().max(40).optional(),
      room: z.string().max(80).optional(),
      priority: priority.optional(),
      due: z.string().describe("Due date, DD-MM-YYYY"),
      assignee: z.string().max(80).optional().describe("Name of the person to assign"),
      issue: z.string().max(2000).optional(),
      instructions: z.string().max(2000).optional(),
    }),
    eager_input_streaming: true,
    run: async (i) => {
      if (!ctx.isAdmin) return ADMINS_ONLY;
      const needed = i.kind === "housekeeping" ? "housekeeping" : "maintenance";
      if (!ctx.modules.includes(needed)) return out({ notAllowed: `${needed === "housekeeping" ? "Housekeeping" : "Maintenance"} isn't switched on.` });
      const due = displayDate(i.due);
      if (!due) return out({ problem: "Give the due date as DD-MM-YYYY." });
      const asset = i.kind !== "housekeeping" && i.asset_code ? await findAsset(i.asset_code) : null;
      if (asset && "error" in asset) return out({ problem: asset.error });
      const room = i.room ? await findRoom(i.room) : null;
      if (room && "error" in room) return out({ problem: room.error });
      if (i.kind === "housekeeping" && !room) return out({ problem: "Say which room to clean." });
      if (i.kind !== "housekeeping" && !asset && !room) return out({ problem: "Say which asset, or the room if it isn't about one asset." });
      const person = i.assignee ? await findPerson(i.assignee) : null;
      if (person && "error" in person) return out({ problem: person.error });
      return store(
        "work_order",
        {
          kind: i.kind,
          title: i.title,
          assetId: asset?.id ?? null,
          assetLabel: asset?.label ?? null,
          roomId: room?.id ?? null,
          roomLabel: room?.label ?? null,
          priority: i.priority ?? "medium",
          due,
          assigneeId: person?.id ?? null,
          assigneeName: person?.name ?? null,
          issue: i.issue ?? "",
          instructions: i.instructions ?? "",
        },
        `Add a ${i.kind} job: ${i.title}, due ${due}${person ? `, for ${person.name}` : ""}`,
      );
    },
  });

  const assignment = betaZodTool({
    name: "propose_assignment",
    description: "Suggest assigning (or reassigning) an existing work order to someone, for the person to confirm. Admins only.",
    inputSchema: z.object({
      work_order_code: z.string().min(1).max(40),
      assignee: z.string().min(1).max(80).describe("Name of the person"),
    }),
    eager_input_streaming: true,
    run: async (i) => {
      if (!ctx.isAdmin) return ADMINS_ONLY;
      const { data: wo } = await supabase.from("work_orders").select("id, code, title, status").eq("organization_id", orgId).ilike("code", clean(i.work_order_code)).maybeSingle();
      if (!wo) return out({ problem: `No work order numbered ${i.work_order_code}.` });
      if (wo.status === "completed" || wo.status === "cancelled") return out({ problem: `${wo.code} is ${wo.status}; it can't be assigned.` });
      const person = await findPerson(i.assignee);
      if ("error" in person) return out({ problem: person.error });
      return store(
        "assign_work_order",
        { workOrderId: wo.id, workOrderLabel: `${wo.code} · ${wo.title}`, assigneeId: person.id, assigneeName: person.name },
        `Assign ${wo.code} (${wo.title}) to ${person.name}`,
      );
    },
  });

  const pmSchedule = betaZodTool({
    name: "propose_pm_schedule",
    description: "Suggest starting a preventive maintenance checklist on one or more assets from a first due date, for the person to confirm. Admins only.",
    inputSchema: z.object({
      checklist: z.string().min(1).max(120).describe("The checklist template's name"),
      asset_codes: z.array(z.string().min(1).max(40)).min(1).max(100),
      first_due: z.string().describe("DD-MM-YYYY"),
    }),
    eager_input_streaming: true,
    run: async (i) => {
      if (!ctx.isAdmin) return ADMINS_ONLY;
      if (!ctx.modules.includes("maintenance")) return out({ notAllowed: "Maintenance isn't switched on." });
      const firstDue = displayDate(i.first_due);
      if (!firstDue) return out({ problem: "Give the first due date as DD-MM-YYYY." });
      const { data: templates } = await supabase.from("checklist_templates").select("id, title").eq("organization_id", orgId).eq("kind", "pm").ilike("title", `%${clean(i.checklist)}%`).limit(6);
      const t = templates ?? [];
      if (t.length === 0) return out({ problem: `No preventive checklist called "${i.checklist}".` });
      if (t.length > 1 && !t.some((x) => x.title.toLowerCase() === i.checklist.trim().toLowerCase())) {
        return out({ problem: `Several checklists match: ${t.map((x) => x.title).join("; ")}. Ask which one.` });
      }
      const template = t.find((x) => x.title.toLowerCase() === i.checklist.trim().toLowerCase()) ?? t[0];
      const codes = [...new Set(i.asset_codes.map((c) => clean(c).toUpperCase()))];
      const { data: assets } = await supabase.from("assets").select("id, code, name").eq("organization_id", orgId).in("code", codes);
      const found = assets ?? [];
      const missing = codes.filter((c) => !found.some((a) => a.code.toUpperCase() === c));
      if (missing.length) return out({ problem: `No asset numbered ${missing.join(", ")}.` });
      return store(
        "pm_schedule",
        { templateId: template.id, templateLabel: template.title, assetIds: found.map((a) => a.id), assetLabels: found.map((a) => `${a.code} · ${a.name}`), firstDue },
        `Start "${template.title}" on ${found.length} ${found.length === 1 ? "asset" : "assets"} from ${firstDue}`,
      );
    },
  });

  const requisition = betaZodTool({
    name: "propose_requisition",
    description: "Suggest a draft purchase request (requisition) in the person's own department, for them to confirm; they send it for approval afterwards.",
    inputSchema: z.object({
      title: z.string().min(1).max(160),
      justification: z.string().max(2000).optional(),
      needed_by: z.string().optional().describe("DD-MM-YYYY"),
      items: z
        .array(
          z.object({
            description: z.string().min(1).max(300),
            specs: z.string().max(1000).optional(),
            quantity: z.number().positive().max(1e9),
            unit: z.string().max(20).optional(),
            est_unit_cost: z.number().min(0).max(1e12).optional(),
          }),
        )
        .min(1)
        .max(50),
    }),
    eager_input_streaming: true,
    run: async (i) => {
      if (!ctx.modules.includes("procurement")) return out({ notAllowed: "Procurement isn't switched on." });
      const neededBy = i.needed_by ? displayDate(i.needed_by) : "";
      if (neededBy === null) return out({ problem: "Give the needed-by date as DD-MM-YYYY." });
      const items = i.items.map((it) => ({
        description: it.description,
        specs: it.specs ?? "",
        quantity: String(Math.round(it.quantity * 1000) / 1000),
        unit: it.unit?.trim() || "nos",
        estUnitCost: it.est_unit_cost !== undefined ? (Math.round(it.est_unit_cost * 100) / 100).toFixed(2) : "",
      }));
      return store("requisition", { title: i.title, justification: i.justification ?? "", neededBy, items }, `Draft a purchase request: ${i.title} (${items.length} ${items.length === 1 ? "item" : "items"})`);
    },
  });

  return [serviceRequest, workOrder, assignment, pmSchedule, requisition];
}
