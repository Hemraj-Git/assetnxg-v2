"use server";

import { requireModule } from "@/lib/auth";
import { isId } from "@/lib/form-actions";

// The chat panel's history: the person's own conversations (RLS keeps them
// private), shown as plain question-and-answer text.

export type ConversationItem = { id: string; title: string; updatedAt: string };
export type ChatLine = { role: "user" | "assistant"; text: string };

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

/** What was asked and answered, without tool calls or thinking. */
export async function loadConversation(id: string): Promise<ChatLine[] | null> {
  if (!isId(id)) return null;
  const { supabase } = await requireModule("ai_assistant");
  const { data: conv } = await supabase.from("assistant_conversations").select("id").eq("id", id).maybeSingle();
  if (!conv) return null;
  const { data } = await supabase.from("assistant_messages").select("role, content").eq("conversation_id", id).order("seq");
  const lines: ChatLine[] = [];
  for (const m of data ?? []) {
    const text = textOf(m.content);
    if (!text) continue;
    const role = m.role === "assistant" ? "assistant" : "user";
    const prev = lines.at(-1);
    // An answer spread over several tool rounds reads as one reply.
    if (prev && prev.role === "assistant" && role === "assistant") prev.text += `\n\n${text}`;
    else lines.push({ role, text });
  }
  return lines;
}

export async function deleteConversation(id: string): Promise<{ error: string | null }> {
  if (!isId(id)) return { error: "That didn't work." };
  const { supabase } = await requireModule("ai_assistant");
  const { error } = await supabase.from("assistant_conversations").delete().eq("id", id);
  return { error: error ? "Couldn't delete it. Try again." : null };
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
