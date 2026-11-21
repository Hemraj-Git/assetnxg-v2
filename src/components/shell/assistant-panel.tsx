"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import { ArrowUp, History, Loader2, MessageSquarePlus, Sparkles, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DetailDrawer, DrawerHeader } from "@/components/ui/detail-drawer";
import { inputClass } from "@/components/ui/field";
import { deleteConversation, listConversations, loadConversation, type ChatLine, type ConversationItem } from "@/lib/assistant-actions";
import { parseMarkdown, type Inline } from "@/lib/assistant/markdown";
import type { AssistantEvent } from "@/app/api/assistant/route";
import { formatDate } from "@/lib/dates";
import { cn } from "cn";

// "Ask AssetNXG" (06 §C): a chat panel on the desk. Answers stream in; record
// numbers link to the record. It only reads for now; proposed actions with
// Confirm come next.

const EXAMPLES = ["Which jobs are overdue?", "What warranties or AMCs end in the next 60 days?", "Which store items are low?", "Give me last month's numbers."];

export function AssistantPanel({ timeZone }: { timeZone: string }) {
  const [open, setOpen] = useState(false);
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
          else if (e.t === "error") setError(e.message);
        }
      }
    } catch (err) {
      if (!ctrl.signal.aborted) setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setWorking(null);
      abort.current = null;
      // Drop an empty reply bubble (stopped, or an error before any text).
      setLines((l) => (l.at(-1)?.role === "assistant" && !l.at(-1)?.text ? l.slice(0, -1) : l));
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
                Ask about your jobs, requests, inspections, assets, contracts, stock or purchases. Answers use only what you can see in AssetNXG. It can&apos;t change anything yet.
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
