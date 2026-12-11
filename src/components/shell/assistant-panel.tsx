"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import { ArrowUp, Check, CircleCheck, History, Loader2, MessageSquarePlus, Pencil, Sparkles, Square, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DetailDrawer, DrawerHeader } from "@/components/ui/detail-drawer";
import { DateInput } from "@/components/ui/date-field";
import { inputClass } from "@/components/ui/field";
import {
  cancelAssistantAction,
  confirmAssistantAction,
  deleteConversation,
  listConversations,
  loadConversation,
  type ChatAction,
  type ChatLine,
  type ConversationItem,
} from "@/lib/assistant-actions";
import { ACTION_TITLE, EDITABLE, actionLines } from "@/lib/assistant/catalog";
import { parseMarkdown, type Inline } from "@/lib/assistant/markdown";
import { PRIORITY_LABEL, SLA_PRIORITIES } from "@/lib/categories";
import type { AssistantEvent } from "@/app/api/assistant/route";
import { formatDate } from "@/lib/dates";
import { cn } from "cn";

// "Ask AssetNXG" (06 §C): a chat panel on the desk. Answers stream in; record
// numbers link to the record. A suggested change shows as a card with
// Confirm / Edit / Cancel; Confirm runs the normal screen's action.

const EXAMPLES = ["Which jobs are overdue?", "What warranties or AMCs end in the next 60 days?", "Which store items are low?", "Give me last month's numbers."];

export function AssistantPanel({ timeZone, initiallyOpen = false }: { timeZone: string; initiallyOpen?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<ConversationItem[] | null>(null);
  const [loading, start] = useTransition();
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [lines, working]);

  const newConversation = () => {
    abort.current?.abort();
    setLines([]);
    setConversationId(null);
    setHistory(null);
    setError(null);
  };

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || working) return;
    setDraft("");
    setError(null);
    setHistory(null);
    setLines((l) => [...l, { role: "user", text: q }, { role: "assistant", text: "" }]);
    setWorking("Thinking");
    const ctrl = new AbortController();
    abort.current = ctrl;
    const append = (text: string) =>
      setLines((l) => {
        const copy = l.slice();
        const lastLine = copy.at(-1);
        if (lastLine?.role === "assistant") copy[copy.length - 1] = { ...lastLine, text: lastLine.text + text };
        return copy;
      });
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, message: q }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? "The assistant couldn't answer. Try again.");
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        let nl = buffer.indexOf("\n");
        while (nl >= 0) {
          const raw = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          nl = buffer.indexOf("\n");
          if (!raw) continue;
          const e = JSON.parse(raw) as AssistantEvent;
          if (e.t === "conversation") setConversationId(e.id);
          else if (e.t === "text") {
            setWorking(null);
            append(e.v);
          } else if (e.t === "tool") setWorking(e.label);
          else if (e.t === "action") {
            // The card goes where it happened; the rest of the answer follows it.
            const card: ChatLine = { role: "action", action: { ...e.action, result: null } };
            setLines((l) => {
              const lastLine = l.at(-1);
              return lastLine?.role === "assistant" && !lastLine.text ? [...l.slice(0, -1), card, lastLine] : [...l, card, { role: "assistant", text: "" }];
            });
          } else if (e.t === "error") setError(e.message);
        }
      }
    } catch (err) {
      if (!ctrl.signal.aborted) setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setWorking(null);
      abort.current = null;
      // Drop empty reply bubbles (stopped, an error before any text, or nothing after a card).
      setLines((l) => l.filter((x) => x.role !== "assistant" || x.text));
    }
  };

  const showHistory = () =>
    start(async () => {
      setHistory(await listConversations());
    });
  const openConversation = (id: string) =>
    start(async () => {
      const loaded = await loadConversation(id);
      if (!loaded) return setError("That conversation isn't there any more.");
      setLines(loaded);
      setConversationId(id);
      setHistory(null);
      setError(null);
    });
  const remove = (id: string) =>
    start(async () => {
      const r = await deleteConversation(id);
      if (r.error) return setError(r.error);
      setHistory((h) => h?.filter((c) => c.id !== id) ?? null);
      if (id === conversationId) newConversation();
    });

  return (
    <>
      <Button variant="ghost" size="icon" aria-label="Ask AssetNXG" title="Ask AssetNXG" onClick={() => setOpen(true)}>
        <Sparkles aria-hidden />
      </Button>
      <DetailDrawer open={open} onOpenChange={setOpen} width={480}>
        <DrawerHeader
          title="Ask AssetNXG"
          tools={
            <>
              <Button variant="ghost" size="icon-sm" aria-label="Earlier conversations" title="Earlier conversations" onClick={showHistory}>
                <History aria-hidden />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label="New conversation" title="New conversation" onClick={newConversation}>
                <MessageSquarePlus aria-hidden />
              </Button>
            </>
          }
        />
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 max-sm:px-4" aria-live="polite" aria-busy={working !== null}>
          {history ? (
            <div className="flex flex-col gap-1">
              <p className="mb-2 text-sm font-semibold">Earlier conversations</p>
              {history.length === 0 && <p className="text-small text-text-2">None yet.</p>}
              {history.map((c) => (
                <div key={c.id} className="group flex items-center gap-2 rounded-sm px-2 py-1.5 hover:bg-sunken">
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => openConversation(c.id)}>
                    <span className="block truncate text-[13.5px]">{c.title}</span>
                    <span className="text-xs text-text-3">{formatDate(c.updatedAt, timeZone)}</span>
                  </button>
                  <Button variant="ghost" size="icon-xs" aria-label={`Delete "${c.title}"`} onClick={() => remove(c.id)}>
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              ))}
            </div>
          ) : lines.length === 0 ? (
            <div className="flex flex-col gap-3">
              <p className="text-[13.5px] text-text-2">
                Ask about your jobs, requests, inspections, assets, contracts, stock or purchases. Answers use only what you can see in AssetNXG. It can also prepare a request, job, assignment, preventive schedule or purchase request for you to confirm.
              </p>
              <div className="flex flex-col gap-1.5">
                {EXAMPLES.map((x) => (
                  <button key={x} type="button" onClick={() => ask(x)} className="rounded-sm border border-border px-3 py-2 text-left text-[13.5px] hover:bg-sunken">
                    {x}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {lines.map((l, i) =>
                l.role === "user" ? (
                  <p key={i} className="ml-8 self-end rounded-md bg-primary-weak px-3 py-2 text-[13.5px] whitespace-pre-wrap">
                    {l.text}
                  </p>
                ) : l.role === "action" ? (
                  <ActionCard
                    key={l.action.id}
                    action={l.action}
                    onNavigate={() => setOpen(false)}
                    onChange={(next) => setLines((all) => all.map((x) => (x.role === "action" && x.action.id === next.id ? { role: "action", action: next } : x)))}
                  />
                ) : (
                  <Answer key={i} text={l.text} onNavigate={() => setOpen(false)} />
                ),
              )}
            </div>
          )}
          {working && (
            <p className="mt-3 flex items-center gap-2 text-small text-text-2">
              <Loader2 aria-hidden className="size-4 animate-spin" /> {working}…
            </p>
          )}
          {loading && <Loader2 aria-label="Loading" className="mt-3 size-4 animate-spin text-text-3" />}
          {error && (
            <p role="alert" className="mt-3 rounded-sm border border-danger/40 bg-danger-tint px-3 py-2 text-small text-danger-ink">
              {error}
            </p>
          )}
          <div ref={end} />
        </div>
        <form
          className="flex flex-none items-end gap-2 border-t border-border px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(draft);
          }}
        >
          <textarea
            aria-label="Your question"
            rows={2}
            maxLength={4000}
            value={draft}
            placeholder="Ask a question"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void ask(draft);
              }
            }}
            className={cn(inputClass, "h-auto min-h-10 flex-1 resize-none py-2")}
          />
          {working ? (
            <Button type="button" variant="secondary" size="icon" aria-label="Stop" onClick={() => abort.current?.abort()}>
              <Square aria-hidden />
            </Button>
          ) : (
            <Button type="submit" size="icon" aria-label="Ask" disabled={!draft.trim()}>
              <ArrowUp aria-hidden />
            </Button>
          )}
        </form>
      </DetailDrawer>
    </>
  );
}

function Answer({ text, onNavigate }: { text: string; onNavigate: () => void }) {
  const blocks = parseMarkdown(text);
  const inline = (parts: Inline[]) =>
    parts.map((p, i) =>
      p.kind === "bold" ? (
        <strong key={i}>{p.text}</strong>
      ) : p.kind === "link" ? (
        <Link key={i} href={p.href} onClick={onNavigate} className="id font-medium">
          {p.text}
        </Link>
      ) : (
        <Fragment key={i}>{p.text}</Fragment>
      ),
    );
  return (
    <div className="flex flex-col gap-2 text-[13.5px] leading-relaxed">
      {blocks.map((b, i) =>
        b.kind === "list" ? (
          <ul key={i} className="ml-4 flex list-disc flex-col gap-1">
            {b.items.map((it, j) => (
              <li key={j}>{inline(it)}</li>
            ))}
          </ul>
        ) : b.kind === "heading" ? (
          <p key={i} className="font-semibold">
            {inline(b.parts)}
          </p>
        ) : (
          <p key={i}>{inline(b.parts)}</p>
        ),
      )}
    </div>
  );
}

/** A suggested change: what will be made, then Confirm / Edit / Cancel. */
function ActionCard({ action, onChange, onNavigate }: { action: ChatAction; onChange: (a: ChatAction) => void; onNavigate: () => void }) {
  const fields = EDITABLE[action.kind];
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(action.status === "proposed" ? (action.result?.error ?? null) : null);
  const [busy, start] = useTransition();
  const payload = (action.payload ?? {}) as Record<string, unknown>;
  const lines = actionLines(action.kind, editing ? { ...payload, ...values } : payload);

  const openEdit = () => {
    setValues(Object.fromEntries(fields.map((f) => [f.key, typeof payload[f.key] === "string" ? (payload[f.key] as string) : ""])));
    setEditing(true);
  };
  const confirm = () =>
    start(async () => {
      const r = await confirmAssistantAction(action.id, editing ? values : null);
      if (r.action) onChange(r.action);
      setProblem(r.error);
      if (!r.error) setEditing(false);
    });
  const cancel = () =>
    start(async () => {
      const r = await cancelAssistantAction(action.id);
      if (r.error) setProblem(r.error);
      else onChange({ ...action, status: "cancelled" });
    });

  const done = action.status === "confirmed";
  const closed = done || action.status === "cancelled" || action.status === "failed";
  return (
    <div className={cn("flex flex-col gap-2 rounded-md border px-3 py-2.5 text-[13.5px]", done ? "border-success/40 bg-success-tint" : "border-border-strong bg-raised")}>
      <p className="flex items-center gap-1.5 font-semibold">
        {done ? <CircleCheck aria-hidden className="size-4 text-success" /> : <Sparkles aria-hidden className="size-4 text-primary-ink" />}
        {ACTION_TITLE[action.kind]}
        {action.status === "cancelled" && <span className="font-normal text-text-3">· cancelled</span>}
      </p>
      {editing ? (
        <div className="flex flex-col gap-2">
          {fields.map((f) => (
            <label key={f.key} className="flex flex-col gap-1">
              <span className="text-xs text-text-2">{f.label}</span>
              {f.type === "date" ? (
                <DateInput label={f.label} value={values[f.key] ?? ""} onChange={(x) => setValues((v) => ({ ...v, [f.key]: x }))} className="w-full" />
              ) : f.type === "textarea" ? (
                <textarea rows={3} value={values[f.key] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} className={cn(inputClass, "h-auto py-1.5")} />
              ) : f.type === "priority" ? (
                <select value={values[f.key] ?? "medium"} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} className={cn(inputClass, "h-8")}>
                  {SLA_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {PRIORITY_LABEL[p]}
                    </option>
                  ))}
                </select>
              ) : (
                <input value={values[f.key] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} className={cn(inputClass, "h-8")} />
              )}
            </label>
          ))}
          <p className="text-xs text-text-3">To change the room, asset or person, ask the assistant.</p>
        </div>
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          {lines.map((l) => (
            <Fragment key={l.label}>
              <dt className="text-text-2">{l.label}</dt>
              <dd className="min-w-0 break-words whitespace-pre-line">{l.value}</dd>
            </Fragment>
          ))}
        </dl>
      )}
      {done && action.result?.message && (
        <p className="text-success-ink">
          {action.result.message}{" "}
          {action.result.link && (
            <Link href={action.result.link} onClick={onNavigate} className="font-medium">
              Open
            </Link>
          )}
        </p>
      )}
      {problem && !closed && (
        <p role="alert" className="text-danger-ink">
          {problem}
        </p>
      )}
      {!closed && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" loading={busy} disabled={action.status === "confirming"} onClick={confirm}>
            <Check aria-hidden /> Confirm
          </Button>
          {fields.length > 0 && !editing && (
            <Button size="sm" variant="secondary" disabled={busy} onClick={openEdit}>
              <Pencil aria-hidden /> Edit
            </Button>
          )}
          <Button size="sm" variant="ghost" disabled={busy || action.status === "confirming"} onClick={editing ? () => setEditing(false) : cancel}>
            <X aria-hidden /> {editing ? "Back" : "Cancel"}
          </Button>
        </div>
      )}
    </div>
  );
}
