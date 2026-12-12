import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { ASSISTANT_MODEL, SYSTEM_PROMPT, factsFor, titleFrom } from "@/lib/assistant/prompt";
import { PROPOSE_LABEL, proposalTools, type ProposedAction } from "@/lib/assistant/propose";
import { TOOL_LABEL, assistantTools } from "@/lib/assistant/tools";
import { getOrgContext, isAdmin } from "@/lib/auth";
import { formatDate, todayIso } from "@/lib/dates";
import { MODULE_INFO } from "@/lib/modules";
import { currencySymbol } from "@/lib/money";
import { canUseAssistant, deskAccess } from "@/lib/procurement";
import { roleSummary } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

// "Ask AssetNXG" (06 §C): one question in, the answer streamed back as
// newline-delimited JSON events. The model reads data only through tools
// that use the signed-in person's own session, so RLS limits it to what
// they may see. The API key stays on the server (env / Vercel).

export const maxDuration = 300;

const Body = z.object({
  conversationId: z.uuid().nullable().optional(),
  message: z.string().trim().min(1).max(4000),
});

/** Events the chat panel reads, one JSON object per line. */
export type AssistantEvent =
  | { t: "conversation"; id: string; title: string }
  | { t: "text"; v: string }
  | { t: "tool"; label: string }
  | { t: "action"; action: ProposedAction }
  | { t: "done" }
  | { t: "error"; message: string };

const MAX_MESSAGES = 200;
const json = (status: number, message: string) => Response.json({ error: message }, { status });

export async function POST(request: Request) {
  const ctx = await getOrgContext();
  if (ctx.status !== "ok") return json(401, "Sign in to use the assistant.");
  if (!ctx.modules.includes("ai_assistant") || !canUseAssistant(deskAccess(ctx.roles, ctx.modules))) {
    return json(403, "The assistant isn't switched on for you here.");
  }
  if (!process.env.ANTHROPIC_API_KEY) return json(503, "The assistant isn't set up yet. Ask your AssetNXG contact.");
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json(400, "Type a question (up to 4,000 characters).");
  const { message } = parsed.data;

  const supabase = await createClient({ orgId: ctx.brand.id });
  let conversation: { id: string; title: string };
  if (parsed.data.conversationId) {
    const { data } = await supabase.from("assistant_conversations").select("id, title").eq("id", parsed.data.conversationId).maybeSingle();
    if (!data) return json(404, "That conversation isn't there any more. Start a new one.");
    conversation = data;
  } else {
    const { data, error } = await supabase
      .from("assistant_conversations")
      .insert({ organization_id: ctx.brand.id, title: titleFrom(message) })
      .select("id, title")
      .single();
    if (error || !data) return json(500, "Couldn't start a conversation. Try again.");
    conversation = data;
  }

  const { data: history, error: historyError } = await supabase
    .from("assistant_messages")
    .select("seq, role, content")
    .eq("conversation_id", conversation.id)
    .order("seq");
  if (historyError) return json(500, "Couldn't read the conversation. Try again.");
  if ((history ?? []).length >= MAX_MESSAGES) return json(409, "This conversation is long. Start a new one to keep answers quick.");

  // The exact content the model saw before, so earlier turns (and their
  // thinking) are passed back unchanged.
  const messages: Anthropic.Beta.BetaMessageParam[] = (history ?? []).map((m) =>
    m.role === "assistant"
      ? { role: "assistant", content: m.content as unknown as Anthropic.Beta.BetaAssistantMessageParam["content"] }
      : { role: "user", content: m.content as unknown as Anthropic.Beta.BetaUserMessageParam["content"] },
  );
  messages.push({ role: "user", content: message });
  const firstNew = history?.length ?? 0;
  const { error: saveError } = await supabase
    .from("assistant_messages")
    .insert({ organization_id: ctx.brand.id, conversation_id: conversation.id, seq: firstNew, role: "user", content: message });
  if (saveError) return json(500, "Couldn't save your question. Try again.");

  const today = todayIso(ctx.timeZone);
  const org = await supabase.from("organizations").select("currency, locale").eq("id", ctx.brand.id).maybeSingle();
  const facts = factsFor({
    orgName: ctx.brand.name,
    personName: ctx.user.fullName ?? ctx.user.email ?? "Someone",
    roles: roleSummary(ctx.roles),
    today: formatDate(today),
    todayIso: today,
    timeZone: ctx.timeZone,
    currency: currencySymbol(org.data?.currency ?? "INR", org.data?.locale ?? "en-IN"),
    modules: ctx.modules.map((m) => MODULE_INFO[m].label).join(", ") || "core features only",
  });
  const client = new Anthropic();
  const encoder = new TextEncoder();

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: AssistantEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`));
      send({ t: "conversation", id: conversation.id, title: conversation.title });
      const toolCtx = { supabase, orgId: ctx.brand.id, modules: ctx.modules, timeZone: ctx.timeZone, today };
      // Read tools, then the suggestion tools; a fixed list, so it stays cached.
      const tools = [
        ...assistantTools(toolCtx),
        ...proposalTools({ ...toolCtx, conversationId: conversation.id, isAdmin: isAdmin(ctx.roles), onProposal: (action) => send({ t: "action", action }) }),
      ];

      const usage = new Map<string, { input: number; output: number; cacheRead: number; cacheWrite: number }>();
      let last: Anthropic.Beta.BetaMessage | null = null;
      let wroteText = false;
      let runner = client.beta.messages.toolRunner(
        {
          model: ASSISTANT_MODEL,
          max_tokens: 32000,
          thinking: { type: "adaptive" },
          output_config: { effort: "medium" },
          // Refusal fallbacks on (06 §C): the API reroutes a declined turn by category.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          // Fixed prompt and tools first, cached; the facts after; the growing
          // conversation cached by the top-level breakpoint.
          system: [
            { type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } },
            { type: "text", text: facts },
          ],
          cache_control: { type: "ephemeral" },
          tools,
          messages,
          max_iterations: 10,
          stream: true,
        },
        { signal: request.signal },
      );

      try {
        for (let attempt = 0; ; attempt++) {
          try {
            for await (const turn of runner) {
              for await (const event of turn) {
                if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
                  wroteText = true;
                  send({ t: "text", v: event.delta.text });
                } else if (event.type === "content_block_start" && event.content_block.type === "tool_use") {
                  send({ t: "tool", label: TOOL_LABEL[event.content_block.name] ?? PROPOSE_LABEL[event.content_block.name] ?? "Looking it up" });
                }
              }
              const m = await turn.finalMessage();
              last = m;
              attempt = 0;
              const u = usage.get(m.model) ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
              u.input += m.usage.input_tokens;
              u.output += m.usage.output_tokens;
              u.cacheRead += m.usage.cache_read_input_tokens ?? 0;
              u.cacheWrite += m.usage.cache_creation_input_tokens ?? 0;
              usage.set(m.model, u);
              if (m.stop_reason === "refusal") break;
              if (m.stop_reason === "max_tokens" && m.content.some((b) => b.type === "tool_use")) break;
            }
            break;
          } catch (err) {
            // A tool input that couldn't be parsed, or a dropped connection:
            // re-issue from what the runner holds, a couple of times.
            if (err instanceof Anthropic.APIError || request.signal.aborted || attempt >= 2) throw err;
            runner = client.beta.messages.toolRunner({ ...runner.params, stream: true }, { signal: request.signal });
          }
        }

        if (last?.stop_reason === "refusal" && !wroteText) send({ t: "text", v: "Sorry, I can't help with that one." });
        if (last?.stop_reason === "max_tokens") send({ t: "text", v: "\n\n(The answer was cut short. Ask for less at a time.)" });

        // Keep what the model saw and said this turn, after the question.
        const all = [...runner.params.messages];
        if (last && all.at(-1)?.role !== "assistant") all.push({ role: "assistant", content: last.content });
        const added = all.slice(messages.length);
        if (added.length) {
          await supabase.from("assistant_messages").insert(
            added.map((m, i) => ({
              organization_id: ctx.brand.id,
              conversation_id: conversation.id,
              seq: firstNew + 1 + i,
              role: m.role,
              content: m.content as unknown as Json,
            })),
          );
        }
        await supabase.from("assistant_conversations").update({ title: conversation.title }).eq("id", conversation.id);
        send({ t: "done" });
      } catch (err) {
        send({ t: "error", message: plainError(err, request.signal.aborted) });
        if (err instanceof Anthropic.APIError) console.error("assistant api error", err.status);
        else if (!request.signal.aborted) console.error("assistant error", err instanceof Error ? err.message : err);
      } finally {
        if (usage.size) {
          await supabase.from("assistant_usage").insert(
            [...usage].map(([model, u]) => ({
              organization_id: ctx.brand.id,
              conversation_id: conversation.id,
              model,
              input_tokens: u.input,
              output_tokens: u.output,
              cache_read_tokens: u.cacheRead,
              cache_write_tokens: u.cacheWrite,
            })),
          );
        }
        controller.close();
      }
    },
  });

  return new Response(body, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}

function plainError(err: unknown, aborted: boolean): string {
  if (aborted) return "Stopped.";
  if (err instanceof Anthropic.RateLimitError) return "The assistant is busy. Try again in a minute.";
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return "The assistant isn't set up correctly. Ask your AssetNXG contact.";
  if (err instanceof Anthropic.APIError && (err.status ?? 0) >= 500) return "The assistant had a problem. Try again in a moment.";
  if (err instanceof Anthropic.APIError) return "The assistant couldn't answer that. Try asking differently.";
  return "Something went wrong. Try again.";
}
