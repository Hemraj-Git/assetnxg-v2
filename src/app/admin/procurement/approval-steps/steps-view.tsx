"use client";

import { useActionState, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus, Power, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormMessage, TextField, inputClass } from "@/components/ui/field";
import { NoticeToast } from "@/components/ui/notice-toast";
import { Panel } from "@/components/ui/panel";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { ROUTE_LABEL, STEP_ROLES, STEP_STAGE_LABEL, approverText, bandPreview, bandText, type Route, type Stage, type StepLike } from "@/lib/procurement";
import { ROLE_LABELS } from "@/lib/roles";
import { cn } from "cn";
import { moveStep, removeStep, saveRules, saveStep, setStepActive } from "./actions";

export type StepRow = StepLike & { id: string };
type Rules = {
  minQuotes: number;
  reminderDays: number;
  onePerPerson: boolean;
  includesTax: boolean;
  poTerms: string;
  poAddress: string;
  poCopies: string[];
  poPrefix: string;
  poEnding: string;
};
type CopyChoice = { id: string; name: string; roles: string };

const STAGE_HELP: Record<Stage, string> = {
  need: "When it is sent: is this needed? The amount is the requester's estimate.",
  spend:
    "After a quotation is selected (by the HOD; on urgent requests the Procurement Manager selects the vendor): is this purchase approved? The amount is the selected quotation.",
  po: "Once the Procurement Manager generates the purchase order, before it goes to the vendor. The amount is the PO total.",
  payment: "When the Procurement Manager asks for a part of a purchase order to be paid, before Accounts pays it. The amount is what is asked for.",
};

export function StepsView({ steps, currency, rules, copyChoices }: { steps: StepRow[]; currency: string; rules: Rules; copyChoices: CopyChoice[] }) {
  const [notice, setNotice] = useState<ActionState>(initialActionState);
  const [editing, setEditing] = useState<{ step: StepRow | null; route: Route; stage: Stage } | null>(null);
  const [removing, setRemoving] = useState<StepRow | null>(null);
  const [busy, start] = useTransition();
  const run = (task: () => Promise<ActionState>) => start(async () => setNotice(await task()));

  return (
    <>
      <NoticeToast notice={notice} />

      {(["standard", "urgent"] as const).map((route) => {
        const preview = bandPreview(steps, route, currency);
        return (
          <section key={route} aria-label={`${ROUTE_LABEL[route]} requests`} className="flex flex-col gap-3">
            <h2 className="text-card-title">{route === "standard" ? "Standard requests" : "Urgent requests"}</h2>
            <div className="rounded-md border border-border bg-sunken px-4 py-3">
              <p className="mb-1 text-xs font-semibold tracking-[.03em] text-text-3 uppercase">Who approves, by amount</p>
              <ul className="flex flex-col gap-1">
                {preview.map((b) => (
                  <li key={b.band} className="text-[13.5px]">
                    <span className="font-medium">{b.band}:</span> {b.chain.length ? b.chain.join(" → ") : "no approval needed"}
                  </li>
                ))}
              </ul>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              {(["need", "spend"] as const).map((stage) => (
                <StagePanel key={stage} route={route} stage={stage} steps={steps} currency={currency} busy={busy} run={run} onEdit={setEditing} onRemove={setRemoving} />
              ))}
            </div>
          </section>
        );
      })}

      <section aria-label="Purchase orders" className="flex flex-col gap-3">
        <h2 className="text-card-title">Purchase orders (standard and urgent)</h2>
        <StagePanel route="standard" stage="po" steps={steps} currency={currency} busy={busy} run={run} onEdit={setEditing} onRemove={setRemoving} />
      </section>

      <section aria-label="Payments" className="flex flex-col gap-3">
        <h2 className="text-card-title">Payments (standard and urgent)</h2>
        {!steps.some((s) => s.stage === "payment" && s.active) && (
          <p role="status" className="rounded-md border border-warning bg-warning-tint px-4 py-3 text-small font-medium text-warning-ink">
            No payment step is on: payments go straight to Accounts, and nobody approves them.
          </p>
        )}
        <StagePanel route="standard" stage="payment" steps={steps} currency={currency} busy={busy} run={run} onEdit={setEditing} onRemove={setRemoving} />
      </section>

      <RulesPanel rules={rules} copyChoices={copyChoices} />

      {editing && (
        <StepDialog
          key={editing.step?.id ?? `${editing.route}-${editing.stage}`}
          editing={editing}
          currency={currency}
          onClose={() => setEditing(null)}
          onDone={(message) => {
            setEditing(null);
            setNotice({ error: null, success: message });
          }}
        />
      )}

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Remove "${removing?.label ?? "this step"}"?`}
        description="New requests won't go through it. Requests already sent keep it. To pause it instead, switch it off."
        confirmLabel="Remove step"
        pending={busy}
        onConfirm={() => {
          const s = removing;
          if (!s) return;
          start(async () => {
            setNotice(await removeStep(s.id));
            setRemoving(null);
          });
        }}
      />
    </>
  );
}

function StagePanel({
  route,
  stage,
  steps,
  currency,
  busy,
  run,
  onEdit,
  onRemove,
}: {
  route: Route;
  stage: Stage;
  steps: StepRow[];
  currency: string;
  busy: boolean;
  run: (task: () => Promise<ActionState>) => void;
  onEdit: (e: { step: StepRow | null; route: Route; stage: Stage }) => void;
  onRemove: (s: StepRow) => void;
}) {
  const list = steps.filter((s) => s.route === route && s.stage === stage).sort((a, b) => a.position - b.position);
  return (
    <Panel
      title={STEP_STAGE_LABEL[stage]}
      action={
        <Button size="sm" variant="secondary" onClick={() => onEdit({ step: null, route, stage })}>
          <Plus aria-hidden /> Add step
        </Button>
      }
    >
      <p className="mb-2 text-small text-text-3">{STAGE_HELP[stage]}</p>
      {list.length === 0 ? (
        <p className="text-small text-text-2">No steps: nobody approves this stage.</p>
      ) : (
        <ol className="flex flex-col">
          {list.map((s, i) => (
            <li key={s.id} className={cn("flex items-start gap-3 border-b border-border py-2 last:border-b-0", !s.active && "opacity-60")}>
              <span className="mt-0.5 w-5 flex-none text-right text-small text-text-3 tabular-nums">{i + 1}.</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[13.5px] font-medium">
                  {s.label}
                  {!s.active && <span className="ml-2 text-xs font-normal text-text-3">(switched off)</span>}
                </span>
                <span className="text-small text-text-2">
                  {approverText(s)} · {bandText(s.amountFrom, s.amountTo, currency)}
                </span>
              </span>
              <span className="flex flex-none gap-0.5">
                <Button size="icon-sm" variant="ghost" aria-label={`Move ${s.label} up`} disabled={busy || i === 0} onClick={() => run(() => moveStep(s.id, "up"))}>
                  <ArrowUp aria-hidden />
                </Button>
                <Button size="icon-sm" variant="ghost" aria-label={`Move ${s.label} down`} disabled={busy || i === list.length - 1} onClick={() => run(() => moveStep(s.id, "down"))}>
                  <ArrowDown aria-hidden />
                </Button>
                <Button size="icon-sm" variant="ghost" aria-label={`Change ${s.label}`} onClick={() => onEdit({ step: s, route, stage })}>
                  <Pencil aria-hidden />
                </Button>
                <Button size="icon-sm" variant="ghost" aria-label={s.active ? `Switch off ${s.label}` : `Switch on ${s.label}`} disabled={busy} onClick={() => run(() => setStepActive(s.id, !s.active))}>
                  <Power aria-hidden />
                </Button>
                <Button size="icon-sm" variant="ghost" aria-label={`Remove ${s.label}`} onClick={() => onRemove(s)}>
                  <Trash2 aria-hidden />
                </Button>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function StepDialog({
  editing,
  currency,
  onClose,
  onDone,
}: {
  editing: { step: StepRow | null; route: Route; stage: Stage };
  currency: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const s = editing.step;
  const [label, setLabel] = useState(s?.label ?? "");
  const [kind, setKind] = useState<StepLike["approverKind"]>(s?.approverKind ?? "role");
  const [roles, setRoles] = useState<string[]>(s ? [...s.roles] : []);
  const [from, setFrom] = useState(s?.amountFrom === null || !s ? "" : String(s.amountFrom));
  const [to, setTo] = useState(s?.amountTo === null || !s ? "" : String(s.amountTo));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle className="text-card-title">{s ? `Change "${s.label}"` : "Add a step"}</DialogTitle>
          <DialogDescription>
            {editing.stage === "po" ? "Purchase orders" : editing.stage === "payment" ? "Payments" : `${ROUTE_LABEL[editing.route]} requests`} · {STEP_STAGE_LABEL[editing.stage].toLowerCase()}. New steps go last; move them with the arrows.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <TextField label="Name of the step" name="step-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder="e.g. Accounts" />
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-[13px] font-medium">Who approves</legend>
            <label className="flex items-center gap-2 text-[13.5px]">
              <input type="radio" name="step-kind" checked={kind === "department_head"} onChange={() => setKind("department_head")} className="accent-(--color-primary)" />
              The head of the requester&apos;s department (or the head above, when the requester is the head)
            </label>
            <label className="flex items-center gap-2 text-[13.5px]">
              <input type="radio" name="step-kind" checked={kind === "role"} onChange={() => setKind("role")} className="accent-(--color-primary)" />
              Anyone with one of these roles:
            </label>
            {kind === "role" && (
              <div className="grid grid-cols-2 gap-1.5 pl-6">
                {STEP_ROLES.map((r) => (
                  <label key={r} className="flex items-center gap-2 text-[13px]">
                    <input
                      type="checkbox"
                      checked={roles.includes(r)}
                      onChange={(e) => setRoles((list) => (e.target.checked ? [...list, r] : list.filter((x) => x !== r)))}
                      className="accent-(--color-primary)"
                    />
                    {ROLE_LABELS[r]}
                  </label>
                ))}
              </div>
            )}
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label={`Above (${currency})`} name="step-from" optional inputMode="decimal" value={from} onChange={(e) => setFrom(e.target.value)} help="Only for amounts above this. Blank: any amount." />
            <TextField label={`Up to and including (${currency})`} name="step-to" optional inputMode="decimal" value={to} onChange={(e) => setTo(e.target.value)} help="Blank: no upper limit." />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button
            type="button"
            loading={pending}
            onClick={() =>
              start(async () => {
                const r = await saveStep({ id: s?.id ?? null, route: editing.route, stage: editing.stage, label, approverKind: kind, roles, amountFrom: from, amountTo: to });
                if (r.error) setError(r.error);
                else onDone(r.success ?? "Saved.");
              })
            }
          >
            {s ? "Save step" : "Add step"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RulesPanel({ rules, copyChoices }: { rules: Rules; copyChoices: CopyChoice[] }) {
  const [state, action, pending] = useActionState(saveRules, initialActionState);
  return (
    <Panel title="Rules">
      <form action={action} className="flex max-w-xl flex-col gap-4">
        {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
        <NoticeToast notice={state} successOnly />
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Minimum quotations" name="min_quotes" type="number" min={1} max={10} defaultValue={rules.minQuotes} help="Before a quotation can be chosen (urgent: 1)." />
          <TextField label="Remind approvers after (days)" name="approval_reminder_days" type="number" min={0} max={30} defaultValue={rules.reminderDays} help="0: no reminders." />
        </div>
        <label className="flex items-start gap-2 text-[13.5px]">
          <input type="checkbox" name="one_approval_per_person" defaultChecked={rules.onePerPerson} className="mt-0.5 accent-(--color-primary)" />
          <span>
            One approval per person
            <span className="block text-xs text-text-3">Nobody approves two steps of the same request.</span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-[13.5px]">
          <input type="checkbox" name="amount_includes_tax" defaultChecked={rules.includesTax} className="mt-0.5 accent-(--color-primary)" />
          <span>
            Amounts include tax
            <span className="block text-xs text-text-3">The spend stage compares the quotation total with tax.</span>
          </span>
        </label>

        <h3 className="mt-2 text-sm font-semibold">Purchase orders</h3>
        <TextField
          label="Number prefix"
          name="po_prefix"
          optional
          maxLength={40}
          defaultValue={rules.poPrefix}
          placeholder="PO"
          help="Numbers read <prefix>-<year>-0001. Blank: PO. SoMS: SOMSQP-PRO-01-FL5-PO."
        />
        <TextField
          label="Number ends with"
          name="po_ending"
          optional
          maxLength={20}
          defaultValue={rules.poEnding}
          placeholder="v1"
          help="Added after the running number. SoMS: v1, so numbers read SOMSQP-PRO-01-FL5-PO-2026-0001-v1. Changes apply to new purchase orders."
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="po_delivery_address" className="text-[13px] font-medium">
            Deliver to <span className="text-xs font-normal text-text-3">(optional)</span>
          </label>
          <textarea
            id="po_delivery_address"
            name="po_delivery_address"
            rows={2}
            maxLength={500}
            defaultValue={rules.poAddress}
            aria-describedby="po_delivery_address-help"
            className={cn(inputClass, "h-auto py-2")}
          />
          <p id="po_delivery_address-help" className="text-xs text-text-3">
            Copied onto each new purchase order. Left blank, new orders use your address from PO terms.
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="po_terms" className="text-[13px] font-medium">
            Standard terms and conditions <span className="text-xs font-normal text-text-3">(optional)</span>
          </label>
          <textarea id="po_terms" name="po_terms" rows={6} maxLength={5000} defaultValue={rules.poTerms} className={cn(inputClass, "h-auto py-2")} />
          <p className="text-xs text-text-3">Copied onto each new purchase order; it can be changed there while it is a draft.</p>
        </div>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1 text-[13px] font-medium">Told when a purchase order is issued</legend>
          {copyChoices.length === 0 ? (
            <p className="text-xs text-text-3">Nobody with a procurement, Accounts or Director role yet.</p>
          ) : (
            <div className="grid gap-1.5 sm:grid-cols-2">
              {copyChoices.map((p) => (
                <label key={p.id} className="flex items-start gap-2 text-[13px]">
                  <input type="checkbox" name="po_copy" value={p.id} defaultChecked={rules.poCopies.includes(p.id)} className="mt-0.5 accent-(--color-primary)" />
                  <span>
                    {p.name}
                    <span className="block text-xs text-text-3">{p.roles}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
          <p className="text-xs text-text-3">E.g. the Director and the Head of Accounts (SOMSQP-PRO-01 5.7).</p>
        </fieldset>
        <Button type="submit" className="w-fit" loading={pending}>
          Save rules
        </Button>
      </form>
    </Panel>
  );
}
