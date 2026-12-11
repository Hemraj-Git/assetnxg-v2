"use client";

import { FormProvider } from "react-hook-form";
import { FormCheckbox, FormRootError, FormSelect, FormText, FormTextarea } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { checklistItemSchema, poDetailsSchema, termTemplateSchema, type ChecklistItemValues, type PoDetailsValues, type TermTemplateValues } from "@/lib/schemas/procurement-forms";
import { useState, useTransition } from "react";
import { CircleCheck, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NoticeToast } from "@/components/ui/notice-toast";
import { Panel } from "@/components/ui/panel";
import { StatusChip } from "@/components/ui/status-chip";
import { saveChecklistItem, savePoDetails, saveTermTemplate, type TermsResult } from "@/lib/po-terms-actions";
import { CHECK_HEADING_LABEL, TERM_SECTION_LABEL, type CheckHeading, type TermSection } from "@/lib/procurement";
import { cn } from "cn";
import { PaymentPlans, type PlanRow } from "./payment-plans";

type Template = { id: string; section: TermSection; name: string; body: string; isDefault: boolean; active: boolean };
type Check = { id: string; kind: "goods" | "service"; heading: CheckHeading; label: string; position: number; defaultOn: boolean; active: boolean };
type Details = { orgAddress: string; invoiceTo: string; gstNo: string; deliveryPhone: string };

export function PoTermsView({
  canEdit,
  isAdmin,
  templates,
  checks,
  plans,
  details,
}: {
  canEdit: boolean;
  isAdmin: boolean;
  templates: Template[];
  checks: Check[];
  plans: PlanRow[];
  details: Details;
}) {
  const [notice, setNotice] = useState<TermsResult>({ error: null, success: null });
  const [editingTemplate, setEditingTemplate] = useState<{ section: TermSection; t: Template | null } | null>(null);
  const [editingCheck, setEditingCheck] = useState<{ kind: "goods" | "service"; c: Check | null } | null>(null);

  return (
    <>
      <NoticeToast notice={notice} />
      {/* Payment terms are written from each PO's payment schedule (owner,
          10-12-2026), so their templates are the payment plans, not text. */}
      <p className="text-small text-text-3">Payment terms are written from each order&apos;s payment schedule; the plans it starts from are under Payment plans, further down.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        {(["delivery", "terms"] as TermSection[]).map((section) => {
          const list = templates.filter((t) => t.section === section);
          return (
            <Panel
              key={section}
              title={TERM_SECTION_LABEL[section]}
              action={
                canEdit ? (
                  <Button size="sm" variant="ghost" onClick={() => setEditingTemplate({ section, t: null })}>
                    <Plus aria-hidden /> Add
                  </Button>
                ) : undefined
              }
            >
              {list.length === 0 ? (
                <p className="text-small text-text-3">None yet.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border">
                  {list.map((t) => (
                    <li key={t.id} className={cn("flex flex-col gap-1 py-2 first:pt-0", !t.active && "opacity-60")}>
                      <span className="flex items-center gap-2">
                        <span className="flex-1 font-medium">{t.name}</span>
                        {t.isDefault && (
                          <StatusChip tone="success" icon={CircleCheck}>
                            Default
                          </StatusChip>
                        )}
                        {!t.active && <span className="text-xs text-text-3">Not used</span>}
                        {canEdit && (
                          <Button size="icon-sm" variant="ghost" aria-label={`Change ${t.name}`} onClick={() => setEditingTemplate({ section, t })}>
                            <Pencil aria-hidden />
                          </Button>
                        )}
                      </span>
                      <span className="line-clamp-3 text-small whitespace-pre-line text-text-2">{t.body}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {(["goods", "service"] as const).map((kind) => (
          <Panel
            key={kind}
            title={kind === "goods" ? "What the vendor must provide with goods" : "What the vendor must provide with a service"}
            action={
              canEdit ? (
                <Button size="sm" variant="ghost" onClick={() => setEditingCheck({ kind, c: null })}>
                  <Plus aria-hidden /> Add
                </Button>
              ) : undefined
            }
          >
            {(kind === "goods" ? (["delivery", "invoice"] as CheckHeading[]) : (["service", "invoice"] as CheckHeading[])).map((h) => {
              const list = checks.filter((c) => c.kind === kind && c.heading === h);
              return (
                <div key={h} className="flex flex-col gap-1 pb-3 last:pb-0">
                  <span className="text-xs font-medium text-text-3 uppercase">{CHECK_HEADING_LABEL[h]}</span>
                  {list.length === 0 ? (
                    <span className="text-small text-text-3">None.</span>
                  ) : (
                    list.map((c) => (
                      <span key={c.id} className={cn("flex items-center gap-2 text-cell", !c.active && "opacity-60")}>
                        <span className="flex-1">{c.label}</span>
                        {c.defaultOn && <span className="text-xs text-text-3">Ticked on new POs</span>}
                        {!c.active && <span className="text-xs text-text-3">Not used</span>}
                        {canEdit && (
                          <Button size="icon-sm" variant="ghost" aria-label={`Change ${c.label}`} onClick={() => setEditingCheck({ kind, c })}>
                            <Pencil aria-hidden />
                          </Button>
                        )}
                      </span>
                    ))
                  )}
                </div>
              );
            })}
          </Panel>
        ))}
      </div>

      <PaymentPlans plans={plans} canEdit={canEdit} onNotice={setNotice} />

      <DetailsPanel details={details} canEdit={isAdmin} onNotice={setNotice} />

      {editingTemplate && (
        <TemplateDialog
          section={editingTemplate.section}
          template={editingTemplate.t}
          onClose={() => setEditingTemplate(null)}
          onDone={(n) => {
            setEditingTemplate(null);
            setNotice(n);
          }}
        />
      )}
      {editingCheck && (
        <CheckDialog
          kind={editingCheck.kind}
          check={editingCheck.c}
          nextPosition={Math.max(0, ...checks.map((c) => c.position)) + 1}
          onClose={() => setEditingCheck(null)}
          onDone={(n) => {
            setEditingCheck(null);
            setNotice(n);
          }}
        />
      )}
    </>
  );
}

function TemplateDialog({ section, template, onClose, onDone }: { section: TermSection; template: Template | null; onClose: () => void; onDone: (n: TermsResult) => void }) {
  const form = useZodForm<TermTemplateValues>(termTemplateSchema, {
    name: template?.name ?? "",
    body: template?.body ?? "",
    isDefault: template?.isDefault ?? false,
    active: template?.active ?? true,
  });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) => {
    form.clearErrors("root.server");
    start(async () => {
      const r = await saveTermTemplate({ id: template?.id ?? null, section, ...v });
      if (r.error) form.setError("root.server", { message: r.error });
      else onDone(r);
    });
  });
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <FormProvider {...form}>
          <DialogHeader>
            <DialogTitle className="text-card-title">{template ? `Change ${template.name}` : `Add ${TERM_SECTION_LABEL[section].toLowerCase()}`}</DialogTitle>
            <DialogDescription>A purchase order can start from it; the Procurement Manager can still change the text on each order.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <FormRootError />
            <FormText label="Name" name="name" maxLength={80} placeholder="e.g. 30 days" />
            <FormTextarea label="Text" name="body" rows={6} maxLength={4000} />
            <FormCheckbox name="isDefault" label="Use it on new purchase orders (the default)" />
            <FormCheckbox name="active" label="In use (untick to stop offering it)" />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              Back
            </Button>
            <Button type="button" loading={pending} onClick={() => void submit()}>
              Save
            </Button>
          </DialogFooter>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

function CheckDialog({
  kind,
  check,
  nextPosition,
  onClose,
  onDone,
}: {
  kind: "goods" | "service";
  check: Check | null;
  nextPosition: number;
  onClose: () => void;
  onDone: (n: TermsResult) => void;
}) {
  const headings: CheckHeading[] = kind === "goods" ? ["delivery", "invoice"] : ["service", "invoice"];
  const form = useZodForm<ChecklistItemValues>(checklistItemSchema, {
    heading: check?.heading ?? headings[0],
    label: check?.label ?? "",
    defaultOn: check?.defaultOn ?? false,
    active: check?.active ?? true,
  });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) => {
    form.clearErrors("root.server");
    start(async () => {
      const r = await saveChecklistItem({ id: check?.id ?? null, kind, heading: v.heading as CheckHeading, label: v.label, defaultOn: v.defaultOn, active: v.active, position: check?.position ?? nextPosition });
      if (r.error) form.setError("root.server", { message: r.error });
      else onDone(r);
    });
  });
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <FormProvider {...form}>
          <DialogHeader>
            <DialogTitle className="text-card-title">{check ? "Change the item" : kind === "goods" ? "Add an item for goods" : "Add an item for a service"}</DialogTitle>
            <DialogDescription>What the vendor must provide, ticked on each purchase order.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <FormRootError />
            {!check && <FormSelect label="Under" name="heading" options={headings.map((h) => ({ value: h, label: CHECK_HEADING_LABEL[h] }))} />}
            <FormText label="Item" name="label" maxLength={120} placeholder="e.g. Test certificate" />
            <FormCheckbox name="defaultOn" label="Ticked on new purchase orders" />
            <FormCheckbox name="active" label="In use" />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              Back
            </Button>
            <Button type="button" loading={pending} onClick={() => void submit()}>
              Save
            </Button>
          </DialogFooter>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

function DetailsPanel({ details, canEdit, onNotice }: { details: Details; canEdit: boolean; onNotice: (n: TermsResult) => void }) {
  const form = useZodForm<PoDetailsValues>(poDetailsSchema, { orgAddress: details.orgAddress, invoiceTo: details.invoiceTo, gstNo: details.gstNo, deliveryPhone: details.deliveryPhone });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) => start(async () => onNotice(await savePoDetails({ ...v, gstNo: v.gstNo.trim().toUpperCase() }))));
  return (
    <Panel title="Your details on the purchase order">
      <FormProvider {...form}>
        <div className="grid gap-4 md:grid-cols-2">
          <FormTextarea label="Organisation's address (under the name)" name="orgAddress" rows={3} maxLength={500} disabled={!canEdit} />
          <FormTextarea label="Invoice to" name="invoiceTo" rows={3} maxLength={500} disabled={!canEdit} />
          <FormText label="GST number" name="gstNo" maxLength={15} disabled={!canEdit} className="[&_input]:uppercase" />
          <FormText label="Phone for deliveries" name="deliveryPhone" maxLength={20} disabled={!canEdit} />
        </div>
        {canEdit ? (
          <Button className="mt-4 w-fit" loading={pending} onClick={() => void submit()}>
            Save details
          </Button>
        ) : (
          <p className="mt-3 text-small text-text-3">An Admin changes these.</p>
        )}
      </FormProvider>
    </Panel>
  );
}
