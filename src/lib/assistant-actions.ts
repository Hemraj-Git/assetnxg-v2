"use server";

import { raiseRequest } from "@/app/admin/service-requests/actions";
import { assignWorkOrder, createWorkOrder } from "@/app/admin/work-orders/actions";
import { startSchedules } from "@/app/admin/work-orders/schedule-actions";
import { PAYLOAD, applyEdits, isActionKind, type ActionKind } from "@/lib/assistant/catalog";
import { isAdmin, requireModule } from "@/lib/auth";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, initialActionState, isId } from "@/lib/form-actions";
import { saveRequisition } from "@/lib/requisition-actions";
import type { Json } from "@/lib/supabase/database.types";

// The chat panel's history and its suggestion cards. Conversations and
// actions are the person's own (RLS). Confirm runs the same Server Action
// the normal screen uses, so its checks, numbering and RLS all apply.

export type ConversationItem = { id: string; title: string; updatedAt: string };
export type ActionStatus = "proposed" | "confirming" | "confirmed" | "cancelled" | "failed";
export type ChatAction = { id: string; kind: ActionKind; summary: string; payload: unknown; status: ActionStatus; result: { message?: string; error?: string; link?: string } | null };
export type ChatLine = { role: "user" | "assistant"; text: string } | { role: "action"; action: ChatAction };

export async function listConversations(): Promise<ConversationItem[]> {
  const { ctx, supabase } = await requireModule("ai_assistant");
  const { data } = await supabase
    .from("assistant_conversations")
    .select("id, title, updated_at")
    .eq("organization_id", ctx.brand.id)
    .order("updated_at", { ascending: false })
    .limit(30);
  return (data ?? []).map((c) => ({ id: c.id, title: c.title, updatedAt: c.updated_at }));
}

/** What was asked and answered, and the cards, in order; no tool calls or thinking. */
export async function loadConversation(id: string): Promise<ChatLine[] | null> {
  if (!isId(id)) return null;
  const { supabase } = await requireModule("ai_assistant");
  const { data: conv } = await supabase.from("assistant_conversations").select("id").eq("id", id).maybeSingle();
  if (!conv) return null;
  const [{ data: msgs }, { data: acts }] = await Promise.all([
    supabase.from("assistant_messages").select("role, content, created_at, seq").eq("conversation_id", id).order("seq"),
    supabase.from("assistant_actions").select("id, kind, summary, payload, status, result, created_at").eq("conversation_id", id).order("created_at"),
  ]);
  type Timed = { at: string; order: number; line: ChatLine };
  const timed: Timed[] = [];
  for (const m of msgs ?? []) {
    const text = textOf(m.content);
    if (text) timed.push({ at: m.created_at, order: m.seq, line: { role: m.role === "assistant" ? "assistant" : "user", text } });
  }
  for (const a of acts ?? []) {
    if (!isActionKind(a.kind)) continue;
    timed.push({ at: a.created_at, order: -1, line: { role: "action", action: toChatAction(a) } });
  }
  // A turn's question is stored first and its answer after the run, so a
  // card made during the run falls between them.
  timed.sort((x, y) => x.at.localeCompare(y.at) || x.order - y.order);
  const lines: ChatLine[] = [];
  for (const { line } of timed) {
    const prev = lines.at(-1);
    // An answer spread over several tool rounds reads as one reply.
    if (prev?.role === "assistant" && line.role === "assistant") prev.text += `\n\n${line.text}`;
    else lines.push(line);
  }
  return lines;
}

export async function deleteConversation(id: string): Promise<{ error: string | null }> {
  if (!isId(id)) return { error: "That didn't work." };
  const { supabase } = await requireModule("ai_assistant");
  const { error } = await supabase.from("assistant_conversations").delete().eq("id", id);
  return { error: error ? "Couldn't delete it. Try again." : null };
}

const ADMIN_KINDS: readonly ActionKind[] = ["service_request", "work_order", "assign_work_order", "pm_schedule"];

/** Do it: the card's (edited) details through the normal screen's action. */
export async function confirmAssistantAction(id: string, edits: Record<string, string> | null): Promise<{ action: ChatAction | null; error: string | null }> {
  const { ctx, supabase } = await requireModule("ai_assistant");
  if (!isId(id)) return { action: null, error: TRY_AGAIN };
  const { data: row } = await supabase.from("assistant_actions").select("id, kind, summary, payload, status, result, created_at").eq("id", id).maybeSingle();
  if (!row || !isActionKind(row.kind)) return { action: null, error: "That suggestion isn't there any more." };
  const kind = row.kind;
  if (ADMIN_KINDS.includes(kind) && !isAdmin(ctx.roles)) return { action: toChatAction(row), error: "Only Admins can do this." };
  const parsed = PAYLOAD[kind].safeParse(applyEdits(kind, row.payload, edits));
  if (!parsed.success) return { action: toChatAction(row), error: parsed.error.issues[0]?.message ?? "Check the details." };

  const claimed = await supabase.rpc("claim_assistant_action", { p_id: id, p_payload: parsed.data as Json });
  if (claimed.error) return { action: toChatAction(row), error: plainDbError(claimed.error, TRY_AGAIN) };

  let outcome: { error: string | null; success: string | null; link?: string };
  try {
    outcome = await run(kind, parsed.data);
  } catch (err) {
    // A redirect or not-found from the action: put the card back, then let Next handle it.
    await supabase.rpc("settle_assistant_action", { p_id: id, p_done: false, p_result: { error: TRY_AGAIN } });
    throw err;
  }
  const done = !outcome.error;
  const result = done ? { message: outcome.success ?? "Done.", ...(outcome.link ? { link: outcome.link } : {}) } : { error: outcome.error ?? TRY_AGAIN };
  await supabase.rpc("settle_assistant_action", { p_id: id, p_done: done, p_result: result });
  return {
    action: { ...toChatAction(row), payload: parsed.data, status: done ? "confirmed" : "proposed", result },
    error: done ? null : result.error ?? TRY_AGAIN,
  };
}

export async function cancelAssistantAction(id: string): Promise<{ error: string | null }> {
  if (!isId(id)) return { error: TRY_AGAIN };
  const { supabase } = await requireModule("ai_assistant");
  const { error } = await supabase.rpc("cancel_assistant_action", { p_id: id });
  return { error: error ? plainDbError(error, TRY_AGAIN) : null };
}

async function run(kind: ActionKind, payload: unknown): Promise<{ error: string | null; success: string | null; link?: string }> {
  switch (kind) {
    case "service_request": {
      const p = PAYLOAD.service_request.parse(payload);
      const fd = new FormData();
      fd.set("kind", p.kind);
      fd.set("room_id", p.roomId);
      fd.set("asset_id", p.assetId ?? "");
      fd.set("title", p.title);
      fd.set("description", p.description);
      fd.set("priority", p.priority);
      return raiseRequest(initialActionState, fd);
    }
    case "work_order": {
      const p = PAYLOAD.work_order.parse(payload);
      const fd = new FormData();
      fd.set("title", p.title);
      fd.set("issue_logged", p.issue);
      fd.set("instructions", p.instructions);
      fd.set("asset_id", p.assetId ?? "");
      fd.set("room_id", p.roomId ?? "");
      fd.set("assigned_to", p.assigneeId ?? "");
      fd.set("template_id", "");
      fd.set("priority", p.priority);
      fd.set("due_on", p.due);
      return createWorkOrder(p.kind, initialActionState, fd);
    }
    case "assign_work_order": {
      const p = PAYLOAD.assign_work_order.parse(payload);
      const r = await assignWorkOrder(p.workOrderId, p.assigneeId);
      return { ...r, link: `/admin/work-orders?open=${p.workOrderId}` };
    }
    case "pm_schedule": {
      const p = PAYLOAD.pm_schedule.parse(payload);
      const r = await startSchedules(p.templateId, p.assetIds, p.firstDue);
      return { error: r.error, success: r.success, link: "/admin/work-orders/preventive" };
    }
    case "requisition": {
      const p = PAYLOAD.requisition.parse(payload);
      const r = await saveRequisition({ id: null, kind: "goods", title: p.title, justification: p.justification, neededBy: p.neededBy, items: p.items, urgent: false, urgentBasis: "", urgentImpact: "", send: false });
      return { error: r.error, success: r.success ? `${r.success} It's a draft: open it to check and send it.` : null, link: r.id ? `/admin/procurement/requisitions?open=${r.id}` : undefined };
    }
  }
}

function toChatAction(a: { id: string; kind: string; summary: string; payload: unknown; status: string; result: unknown }): ChatAction {
  const r = a.result && typeof a.result === "object" ? (a.result as { message?: unknown; error?: unknown; link?: unknown }) : null;
  return {
    id: a.id,
    kind: a.kind as ActionKind,
    summary: a.summary,
    payload: a.payload,
    status: a.status as ActionStatus,
    result: r ? { message: typeof r.message === "string" ? r.message : undefined, error: typeof r.error === "string" ? r.error : undefined, ...(typeof r.link === "string" ? { link: r.link } : {}) } : null,
  };
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  return content
    .filter((b): b is { type: "text"; text: string } => typeof b === "object" && b !== null && b.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("")
    .trim();
}
