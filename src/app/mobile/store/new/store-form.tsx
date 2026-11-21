"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Plus, Search, Send, Trash2 } from "lucide-react";
import { Button, Card, ScreenHeader, StickyActionBar, TextButton, TextField, Toast } from "@/components/field";
import { raiseMaterialRequest } from "@/lib/store-actions";
import type { StoreItem } from "@/lib/store-server";

type Line = { item: StoreItem; quantity: string };

export function StoreForm({ items }: { items: StoreItem[] }) {
  const router = useRouter();
  const [purpose, setPurpose] = useState("");
  const [neededBy, setNeededBy] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [find, setFind] = useState("");
  const [tried, setTried] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const matches = useMemo(() => {
    const q = find.trim().toLowerCase();
    if (!q) return [];
    const taken = new Set(lines.map((l) => l.item.id));
    return items.filter((i) => !taken.has(i.id) && `${i.name} ${i.code}`.toLowerCase().includes(q)).slice(0, 8);
  }, [find, items, lines]);

  const add = (item: StoreItem) => {
    setLines((l) => (l.length >= 30 ? l : [...l, { item, quantity: "1" }]));
    setFind("");
  };
  const send = () => {
    setTried(true);
    if (!purpose.trim() || lines.length === 0) return;
    start(async () => {
      const r = await raiseMaterialRequest({ purpose, neededBy, lines: lines.map((l) => ({ spareId: l.item.id, quantity: l.quantity })) });
      if (r.error) setToast(r.error);
      else if (r.id) router.replace(`/mobile/store/${r.id}?done=${encodeURIComponent(r.success ?? "")}`);
    });
  };

  return (
    <>
      <ScreenHeader kicker="New" title="Ask the store" backHref="/mobile/store" />
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 [&>*]:shrink-0">
        <TextField
          label="What is it for?"
          required
          maxLength={300}
          value={purpose}
          onChange={(e) => setPurpose(e.target.value)}
          placeholder="e.g. AC repair, Block B"
          error={tried && !purpose.trim() ? "Say what it is for." : undefined}
        />
        <TextField label="Needed by" inputMode="numeric" value={neededBy} onChange={(e) => setNeededBy(e.target.value)} placeholder="DD-MM-YYYY" hint="Optional." />

        <div className="flex flex-col gap-3">
          <span className="text-[15px] font-semibold">Items</span>
          {lines.map((l, i) => (
            <Card key={l.item.id} className="gap-3">
              <div className="flex items-start justify-between gap-3">
                <span className="flex min-w-0 flex-col">
                  <span className="text-base font-semibold">{l.item.name}</span>
                  <span className="text-sm text-text-2">
                    {l.item.code} · {l.item.inStock > 0 ? `${l.item.inStock} in the store` : "none in the store now"}
                  </span>
                </span>
                <TextButton onClick={() => setLines((all) => all.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4" aria-hidden /> Remove
                </TextButton>
              </div>
              <TextField
                label="How many"
                inputMode="numeric"
                value={l.quantity}
                onChange={(e) => setLines((all) => all.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))}
                error={tried && !/^\d+$/.test(l.quantity.trim()) ? "A whole number." : undefined}
              />
            </Card>
          ))}
          {tried && lines.length === 0 ? <p className="m-0 text-[15px] font-medium text-danger">Add at least one item.</p> : null}

          {lines.length < 30 ? (
            <Card className="gap-3">
              <TextField label={lines.length ? "Add another item" : "Find an item"} icon={Search} value={find} onChange={(e) => setFind(e.target.value)} placeholder="Name or number" />
              {find.trim() && matches.length === 0 ? <p className="m-0 text-[15px] text-text-2">Nothing in the store matches. For something new, raise a purchase request.</p> : null}
              {matches.map((m) => (
                <Button key={m.id} variant="secondary" icon={Plus} onClick={() => add(m)}>
                  {m.name} · {m.inStock} in store
                </Button>
              ))}
            </Card>
          ) : null}
        </div>
      </main>

      <StickyActionBar>
        <Button icon={Send} loading={busy} onClick={send}>
          Send to the store
        </Button>
      </StickyActionBar>

      {toast ? (
        <div className="pointer-events-none absolute inset-x-3 bottom-[calc(96px+env(safe-area-inset-bottom))] z-40">
          <div className="pointer-events-auto">
            <Toast tone="error" onDismiss={() => setToast(null)}>
              {toast}
            </Toast>
          </div>
        </div>
      ) : null}
    </>
  );
}
