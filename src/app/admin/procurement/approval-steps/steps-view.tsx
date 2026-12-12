"use client";

import { useMoney } from "@/components/org-format";
import { useState, useTransition } from "react";
import { FormProvider, useWatch } from "react-hook-form";
import { ArrowDown, ArrowUp, Pencil, Plus, Power, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormCheckList, FormCheckbox, FormRootError, FormText, FormTextarea } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { NoticeToast } from "@/components/ui/notice-toast";
import { Panel } from "@/components/ui/panel";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { ROUTE_LABEL, STEP_ROLES, STEP_STAGE_LABEL, approverText, bandPreview, bandText, type Route, type Stage, type StepLike } from "@/lib/procurement";
import { ROLE_LABELS } from "@/lib/roles";
import { approvalStepSchema, procurementRulesSchema, type ApprovalStepValues, type ProcurementRulesValues } from "@/lib/schemas/procurement-forms";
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
  const { locale } = useMoney();
  const [editing, setEditing] = useState<{ step: StepRow | null; route: Route; stage: Stage } | null>(null);
  const [removing, setRemoving] = useState<StepRow | null>(null);
  const [busy, start] = useTransition();
  const run = (task: () => Promise<ActionState>) => start(async () => setNotice(await task()));

  return (
    <>
      <NoticeToast notice={notice} />

      {(["standard", "urgent"] as const).map((route) => {
        const preview = bandPreview(steps, route, currency, locale);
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
  const { locale } = useMoney();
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
                  {approverText(s)} · {bandText(s.amountFrom, s.amountTo, currency, locale)}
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
  const form = useZodForm<ApprovalStepValues>(approvalStepSchema, {
    label: s?.label ?? "",
    approverKind: s?.approverKind ?? "role",
    roles: s ? [...s.roles] : [],
    amountFrom: s?.amountFrom == null ? "" : String(s.amountFrom),
    amountTo: s?.amountTo == null ? "" : String(s.amountTo),
  });
  const kind = useWatch({ control: form.control, name: "approverKind" });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) => {
    form.clearErrors("root.server");
    start(async () => {
      const r = await saveStep({ ...v, roles: v.approverKind === "role" ? v.roles : [], id: s?.id ?? null, route: editing.route, stage: editing.stage });
      if (r.error) form.setError("root.server", { message: r.error });
      else onDone(r.success ?? "Saved.");
    });
  });

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <FormProvider {...form}>
          <DialogHeader>
            <DialogTitle className="text-card-title">{s ? `Change "${s.label}"` : "Add a step"}</DialogTitle>
            <DialogDescription>
              {editing.stage === "po" ? "Purchase orders" : editing.stage === "payment" ? "Payments" : `${ROUTE_LABEL[editing.route]} requests`} · {STEP_STAGE_LABEL[editing.stage].toLowerCase()}. New steps go last; move them with the arrows.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <FormRootError />
            <FormText label="Name of the step" name="label" maxLength={80} placeholder="e.g. Accounts" />
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-[13px] font-medium">Who approves</legend>
              <label className="flex items-center gap-2 text-[13.5px]">
                <input type="radio" value="department_head" {...form.register("approverKind")} className="accent-(--color-primary)" />
                The head of the requester&apos;s department (or the head above, when the requester is the head)
              </label>
              <label className="flex items-center gap-2 text-[13.5px]">
                <input type="radio" value="role" {...form.register("approverKind")} className="accent-(--color-primary)" />
                Anyone with one of these roles:
              </label>
              {kind === "role" && (
                <div className="pl-6">
                  <FormCheckList name="roles" legend={<span className="sr-only">Roles that approve</span>} options={STEP_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))} className="grid-cols-2" />
                </div>
              )}
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormText label={`Above (${currency})`} name="amountFrom" optional inputMode="decimal" help="Only for amounts above this. Blank: any amount." />
              <FormText label={`Up to and including (${currency})`} name="amountTo" optional inputMode="decimal" help="Blank: no upper limit." />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="button" loading={pending} onClick={() => void submit()}>
              {s ? "Save step" : "Add step"}
            </Button>
          </DialogFooter>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

function RulesPanel({ rules, copyChoices }: { rules: Rules; copyChoices: CopyChoice[] }) {
  const form = useZodForm<ProcurementRulesValues>(procurementRulesSchema, {
    minQuotes: String(rules.minQuotes),
    reminderDays: String(rules.reminderDays),
    onePerPerson: rules.onePerPerson,
    includesTax: rules.includesTax,
    poPrefix: rules.poPrefix,
    poEnding: rules.poEnding,
    poAddress: rules.poAddress,
    poTerms: rules.poTerms,
    poCopies: rules.poCopies.filter((id) => copyChoices.some((p) => p.id === id)),
  });
  const [notice, setNotice] = useState<ActionState>(initialActionState);
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) => {
    form.clearErrors("root.server");
    start(async () => {
      const r = await saveRules(v);
      if (r.error) form.setError("root.server", { message: r.error });
      else {
        form.reset(v);
        setNotice(r);
      }
    });
  });
  return (
    <Panel title="Rules">
      <FormProvider {...form}>
        <form onSubmit={submit} noValidate className="flex max-w-xl flex-col gap-4">
          <FormRootError />
          <NoticeToast notice={notice} successOnly />
          <div className="grid gap-3 sm:grid-cols-2">
            <FormText label="Minimum quotations" name="minQuotes" type="number" min={1} max={10} help="Before a quotation can be chosen (urgent: 1)." />
            <FormText label="Remind approvers after (days)" name="reminderDays" type="number" min={0} max={30} help="0: no reminders." />
          </div>
          <FormCheckbox name="onePerPerson" label="One approval per person" description="Nobody approves two steps of the same request." />
          <FormCheckbox name="includesTax" label="Amounts include tax" description="The spend stage compares the quotation total with tax." />

          <h3 className="mt-2 text-sm font-semibold">Purchase orders</h3>
          <FormText
            label="Number prefix"
            name="poPrefix"
            optional
            maxLength={40}
            placeholder="PO"
            help="Numbers read <prefix>-<year>-0001. Blank: PO. SoMS: SOMSQP-PRO-01-FL5-PO."
          />
          <FormText
            label="Number ends with"
            name="poEnding"
            optional
            maxLength={20}
            placeholder="v1"
            help="Added after the running number. SoMS: v1, so numbers read SOMSQP-PRO-01-FL5-PO-2026-0001-v1. Changes apply to new purchase orders."
          />
          <FormTextarea
            label="Deliver to"
            name="poAddress"
            optional
            rows={2}
            maxLength={500}
            help="Copied onto each new purchase order. Left blank, new orders use your address from PO terms."
          />
          <FormTextarea
            label="Standard terms and conditions"
            name="poTerms"
            optional
            rows={6}
            maxLength={5000}
            help="Copied onto each new purchase order; it can be changed there while it is a draft."
          />
          <FormCheckList
            name="poCopies"
            legend="Told when a purchase order is issued"
            options={copyChoices.map((p) => ({ value: p.id, label: p.name, description: p.roles }))}
            empty={<p className="text-xs text-text-3">Nobody with a procurement, Accounts or Director role yet.</p>}
            help="E.g. the Director and the Head of Accounts (SOMSQP-PRO-01 5.7)."
          />
          <Button type="submit" className="w-fit" loading={pending}>
            Save rules
          </Button>
        </form>
      </FormProvider>
    </Panel>
  );
}
