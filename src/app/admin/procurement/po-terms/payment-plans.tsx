"use client";

import { useState, useTransition } from "react";
import { CircleCheck, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormMessage, TextField } from "@/components/ui/field";
import { Panel } from "@/components/ui/panel";
import { StatusChip } from "@/components/ui/status-chip";
import { savePaymentPlan } from "@/lib/payment-actions";
import { dueText, scheduleProblem, type PartDraft } from "@/lib/payments";
import { cn } from "cn";
import { PartsEditor } from "../parts-editor";

type Notice = { error: string | null; success: string | null };
export type PlanRow = { id: string; name: string; parts: PartDraft[]; isDefault: boolean; active: boolean };

/** The payment plans a purchase order's schedule can start from (owner,
 *  01-12-2026). The Procurement Manager or an Admin changes them. */
export function PaymentPlans({ plans, canEdit, onNotice }: { plans: PlanRow[]; canEdit: boolean; onNotice: (n: Notice) => void }) {
  const [editing, setEditing] = useState<{ plan: PlanRow | null } | null>(null);
  return (
    <Panel
      title="Payment plans"
      action={
        canEdit ? (
          <Button size="sm" variant="ghost" onClick={() => setEditing({ plan: null })}>
            <Plus aria-hidden /> Add
          </Button>
        ) : undefined
      }
    >
      {plans.length === 0 ? (
        <p className="text-small text-text-3">None yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {plans.map((p) => (
            <li key={p.id} className={cn("flex flex-col gap-1 py-2 first:pt-0", !p.active && "opacity-60")}>
              <span className="flex items-center gap-2">
                <span className="flex-1 font-medium">{p.name}</span>
                {p.isDefault && (
                  <StatusChip tone="success" icon={CircleCheck}>
                    Default
                  </StatusChip>
                )}
                {!p.active && <span className="text-xs text-text-3">Not used</span>}
                {canEdit && (
                  <Button size="icon-sm" variant="ghost" aria-label={`Change ${p.name}`} onClick={() => setEditing({ plan: p })}>
                    <Pencil aria-hidden />
                  </Button>
                )}
              </span>
              <span className="text-small text-text-2">
                {p.parts.map((x) => `${x.percent}% ${x.label}: ${dueText({ due: x.due, daysAfter: Number(x.days) || 0, dueDate: null }).toLowerCase()}`).join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <PlanDialog
          plan={editing.plan}
          onClose={() => setEditing(null)}
          onDone={(n) => {
            setEditing(null);
            onNotice(n);
          }}
        />
      )}
    </Panel>
  );
}

function PlanDialog({ plan, onClose, onDone }: { plan: PlanRow | null; onClose: () => void; onDone: (n: Notice) => void }) {
  const [name, setName] = useState(plan?.name ?? "");
  const [parts, setParts] = useState<PartDraft[]>(plan?.parts.length ? plan.parts : [{ label: "Full payment", percent: "100", due: "after_receipt", days: "30", date: "" }]);
  const [isDefault, setIsDefault] = useState(plan?.isDefault ?? false);
  const [active, setActive] = useState(plan?.active ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="text-card-title">{plan ? `Change ${plan.name}` : "Add a payment plan"}</DialogTitle>
          <DialogDescription>A purchase order can start from it; the Procurement Manager can still change the schedule on each order.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <TextField label="Name" name="pp-name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. 50% advance, 50% after receipt" />
          <PartsEditor parts={parts} onChange={setParts} />
          <label className="flex items-center gap-2 text-[13.5px]">
            <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} className="accent-(--color-primary)" />
            Use it on new purchase orders (the default)
          </label>
          <label className="flex items-center gap-2 text-[13.5px]">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="accent-(--color-primary)" />
            In use (untick to stop offering it)
          </label>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Back
          </Button>
          <Button
            type="button"
            loading={pending}
            onClick={() => {
              if (!name.trim()) return setError("Give it a short name.");
              const problem = scheduleProblem(parts, { plan: true });
              if (problem) return setError(problem);
              start(async () => {
                const r = await savePaymentPlan({ id: plan?.id ?? null, name, parts, isDefault, active });
                if (r.error) setError(r.error);
                else onDone(r);
              });
            }}
          >
            Save the plan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
