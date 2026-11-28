"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus, Send, Trash2, Zap } from "lucide-react";
import { DateField, Button, Card, ScreenHeader, SelectField, SettingRow, StickyActionBar, TextAreaField, TextButton, TextField, Toast, Toggle, SegmentedControl } from "@/components/field";
import { formatAmount } from "@/lib/money";
import { URGENT_BASIS_LABEL, itemProblem, itemsTotal, type ItemDraft, type UrgentBasis, ITEM_TYPE_HINT, type ItemType, type RequestKind } from "@/lib/procurement";
import { saveRequisition } from "@/lib/requisition-actions";

type Editing = {
  id: string;
  code: string;
  returned: boolean;
  title: string;
  justification: string;
  neededBy: string;
  kind: RequestKind;
  items: ItemDraft[];
  urgent: boolean;
  urgentBasis: UrgentBasis | "";
  urgentImpact: string;
};

const blank = (kind: RequestKind = "goods"): ItemDraft =>
  kind === "service"
    ? { description: "", specs: "", quantity: "1", unit: "job", estUnitCost: "", itemType: "service", roomId: "" }
    : { description: "", specs: "", quantity: "1", unit: "nos", estUnitCost: "", itemType: "consumable" };

/** Which box an item's problem belongs under. */
function problemField(problem: string | null): "description" | "quantity" | "cost" | null {
  if (!problem) return null;
  if (problem.startsWith("Enter how many")) return "quantity";
  if (problem.startsWith("Enter the cost")) return "cost";
  return "description";
}

export function PurchaseForm({
  currency,
  editing,
  rooms = [],
}: {
  currency: string;
  editing: Editing | null;
  /** Rooms, for where a service is done. */
  rooms?: { id: string; label: string }[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState(editing?.title ?? "");
  const [why, setWhy] = useState(editing?.justification ?? "");
  const [neededBy, setNeededBy] = useState(editing?.neededBy ?? "");
  const [items, setItems] = useState<ItemDraft[]>(editing?.items.length ? editing.items : [blank()]);
  const [kind, setKind] = useState<RequestKind>(editing?.kind ?? "goods");
  const [urgent, setUrgent] = useState(editing?.urgent ?? false);
  const [basis, setBasis] = useState<UrgentBasis | "">(editing?.urgentBasis ?? "");
  const [impact, setImpact] = useState(editing?.urgentImpact ?? "");
  const [tried, setTried] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const set = (i: number, patch: Partial<ItemDraft>) => setItems((list) => list.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  // Once saved (even if a later step failed: "Saved, but…"), saving again
  // changes that request instead of making a second one.
  const [savedId, setSavedId] = useState<string | null>(editing?.id ?? null);
  const save = (send: boolean) => {
    setTried(true);
    start(async () => {
      const r = await saveRequisition({ id: savedId, kind, title, justification: why, neededBy, items, urgent, urgentBasis: basis, urgentImpact: impact, send });
      if (r.id) setSavedId(r.id);
      if (r.error) setToast(r.error);
      else if (r.id) router.replace(`/mobile/purchases/${r.id}?done=${encodeURIComponent(r.success ?? "")}`);
    });
  };

  return (
    <>
      <ScreenHeader kicker={editing ? editing.code : "New"} title={editing ? "Change the request" : "Purchase request"} backHref={editing ? `/mobile/purchases/${editing.id}` : "/mobile/purchases"} />
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 [&>*]:shrink-0">
        {editing?.returned ? (
          <Card className="border-warning-tint bg-warning-tint">
            <p className="m-0 text-[15px] text-warning-ink">It was sent back. Make the changes asked for, then send it again.</p>
          </Card>
        ) : null}
        <SegmentedControl
          label="What is it for?"
          value={kind}
          onChange={(k) => {
            const next = k as RequestKind;
            setKind(next);
            setItems((list) => list.map((it) => ({ ...blank(next), description: it.description, specs: it.specs, quantity: it.quantity, estUnitCost: it.estUnitCost })));
          }}
          options={[
            { value: "goods", label: "Goods" },
            { value: "service", label: "A service" },
          ]}
        />
        <TextField label={kind === "service" ? "What work is needed?" : "What is it for?"} required maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Two multimeters for the lab" error={tried && !title.trim() ? "Give it a short title." : undefined} />
        <TextAreaField label="Why is it needed?" rows={3} maxLength={2000} value={why} onChange={(e) => setWhy(e.target.value)} hint="Optional. Helps the approvers decide." />
        <DateField label="Needed by" value={neededBy} onChange={setNeededBy} hint="Optional." />

        <Card className="gap-3">
          <SettingRow icon={Zap} title="Urgent" description="Still goes to the HOD first; then the Procurement Manager picks the vendor, without a quotation round.">
            <Toggle label="Urgent" checked={urgent} onChange={setUrgent} />
          </SettingRow>
          {urgent ? (
            <>
              <SelectField
                label="Why is it urgent?"
                required
                placeholder="Choose"
                value={basis}
                onChange={(e) => setBasis(e.target.value as UrgentBasis | "")}
                options={(Object.keys(URGENT_BASIS_LABEL) as UrgentBasis[]).map((b) => ({ value: b, label: URGENT_BASIS_LABEL[b] }))}
                error={tried && !basis ? "Choose why it is urgent." : undefined}
              />
              <TextAreaField
                label="What happens if it isn't bought now?"
                required
                rows={2}
                maxLength={1000}
                value={impact}
                onChange={(e) => setImpact(e.target.value)}
                error={tried && !impact.trim() ? "Say what happens if it waits." : undefined}
              />
            </>
          ) : null}
        </Card>

        <div className="flex flex-col gap-3">
          <span className="text-[15px] font-semibold">Items</span>
          {items.map((it, i) => {
            const problem = tried ? itemProblem(it) : null;
            const on = problemField(problem);
            return (
              <Card key={i} className="gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-text-2">Item {i + 1}</span>
                  {items.length > 1 ? (
                    <TextButton onClick={() => setItems((l) => l.filter((_, j) => j !== i))}>
                      <Trash2 className="h-4 w-4" aria-hidden /> Remove
                    </TextButton>
                  ) : null}
                </div>
                {kind === "goods" ? (
                  <SegmentedControl
                    label={`Item ${i + 1}: asset or consumable`}
                    value={it.itemType ?? "consumable"}
                    onChange={(t) => set(i, { itemType: t as ItemType })}
                    options={[
                      { value: "asset", label: "Asset" },
                      { value: "consumable", label: "Consumable" },
                    ]}
                  />
                ) : null}
                {kind === "goods" ? <p className="m-0 -mt-1 text-sm text-text-2">{ITEM_TYPE_HINT[it.itemType ?? "consumable"]}</p> : null}
                <TextField label={kind === "service" ? "What needs doing" : "What is needed"} required maxLength={300} value={it.description} onChange={(e) => set(i, { description: e.target.value })} error={on === "description" ? (problem ?? undefined) : undefined} />
                <TextField label={kind === "service" ? "Details" : "Make, model or size"} maxLength={1000} value={it.specs} onChange={(e) => set(i, { specs: e.target.value })} hint="Optional." />
                {kind === "service" ? (
                  <SelectField
                    label="Where"
                    placeholder="Not a particular room"
                    value={it.roomId ?? ""}
                    onChange={(e) => set(i, { roomId: e.target.value })}
                    options={rooms.map((r) => ({ value: r.id, label: r.label }))}
                  />
                ) : null}
                <div className="grid grid-cols-2 gap-3">
                  <TextField label="How many" inputMode={it.itemType === "asset" ? "numeric" : "decimal"} value={it.quantity} onChange={(e) => set(i, { quantity: e.target.value })} error={on === "quantity" ? (problem ?? undefined) : undefined} />
                  <TextField label="Unit" maxLength={20} value={it.unit} onChange={(e) => set(i, { unit: e.target.value })} />
                </div>
                <TextField label={`Cost each (${currency})`} inputMode="decimal" value={it.estUnitCost} onChange={(e) => set(i, { estUnitCost: e.target.value })} hint="Your best guess. Leave blank if you don't know." error={on === "cost" ? (problem ?? undefined) : undefined} />
              </Card>
            );
          })}
          {items.length < 50 ? (
            <Button variant="secondary" icon={Plus} onClick={() => setItems((l) => [...l, blank(kind)])}>
              Add another item
            </Button>
          ) : null}
        </div>
      </main>

      <StickyActionBar>
        <p className="m-0 text-[15px] text-text-2">
          Estimate: <span className="font-semibold text-text tabular-nums">{currency} {formatAmount(itemsTotal(items))}</span>
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" loading={busy} onClick={() => save(false)}>
            Save draft
          </Button>
          <Button icon={Send} loading={busy} onClick={() => save(true)}>
            Send for approval
          </Button>
        </div>
      </StickyActionBar>

      {toast ? (
        <div className="pointer-events-none absolute inset-x-3 bottom-[calc(140px+env(safe-area-inset-bottom))] z-40">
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
