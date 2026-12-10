"use client";

import { useState, useTransition } from "react";
import { CircleCheck, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormMessage, SelectField, TextField, inputClass } from "@/components/ui/field";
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
  const [name, setName] = useState(template?.name ?? "");
  const [body, setBody] = useState(template?.body ?? "");
  const [isDefault, setIsDefault] = useState(template?.isDefault ?? false);
  const [active, setActive] = useState(template?.active ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle className="text-card-title">{template ? `Change ${template.name}` : `Add ${TERM_SECTION_LABEL[section].toLowerCase()}`}</DialogTitle>
          <DialogDescription>A purchase order can start from it; the Procurement Manager can still change the text on each order.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <TextField label="Name" name="tt-name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. 30 days" />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="tt-body" className="text-[13px] font-medium">
              Text
            </label>
            <textarea id="tt-body" rows={6} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} className={cn(inputClass, "h-auto py-2")} />
          </div>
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
            onClick={() =>
              start(async () => {
                const r = await saveTermTemplate({ id: template?.id ?? null, section, name, body, isDefault, active });
                if (r.error) setError(r.error);
                else onDone(r);
              })
            }
          >
            Save
          </Button>
        </DialogFooter>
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
  const [heading, setHeading] = useState<CheckHeading>(check?.heading ?? headings[0]);
  const [label, setLabel] = useState(check?.label ?? "");
  const [defaultOn, setDefaultOn] = useState(check?.defaultOn ?? false);
  const [active, setActive] = useState(check?.active ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="text-card-title">{check ? "Change the item" : kind === "goods" ? "Add an item for goods" : "Add an item for a service"}</DialogTitle>
          <DialogDescription>What the vendor must provide, ticked on each purchase order.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {error && <FormMessage tone="error">{error}</FormMessage>}
          {!check && (
            <SelectField
              label="Under"
              name="ck-heading"
              value={heading}
              onChange={(e) => setHeading(e.target.value as CheckHeading)}
              options={headings.map((h) => ({ value: h, label: CHECK_HEADING_LABEL[h] }))}
            />
          )}
          <TextField label="Item" name="ck-label" maxLength={120} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Test certificate" />
          <label className="flex items-center gap-2 text-[13.5px]">
            <input type="checkbox" checked={defaultOn} onChange={(e) => setDefaultOn(e.target.checked)} className="accent-(--color-primary)" />
            Ticked on new purchase orders
          </label>
          <label className="flex items-center gap-2 text-[13.5px]">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="accent-(--color-primary)" />
            In use
          </label>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Back
          </Button>
          <Button
            type="button"
            loading={pending}
            onClick={() =>
              start(async () => {
                const r = await saveChecklistItem({ id: check?.id ?? null, kind, heading, label, defaultOn, active, position: check?.position ?? nextPosition });
                if (r.error) setError(r.error);
                else onDone(r);
              })
            }
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DetailsPanel({ details, canEdit, onNotice }: { details: Details; canEdit: boolean; onNotice: (n: TermsResult) => void }) {
  const [v, setV] = useState(details);
  const [pending, start] = useTransition();
  const area = (key: "orgAddress" | "invoiceTo", label: string) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`pd-${key}`} className="text-[13px] font-medium">
        {label}
      </label>
      <textarea
        id={`pd-${key}`}
        rows={3}
        maxLength={500}
        disabled={!canEdit}
        value={v[key]}
        onChange={(e) => setV({ ...v, [key]: e.target.value })}
        className={cn(inputClass, "h-auto py-2 disabled:opacity-70")}
      />
    </div>
  );
  return (
    <Panel title="Your details on the purchase order">
      <div className="grid gap-4 md:grid-cols-2">
        {area("orgAddress", "Organisation's address (under the name)")}
        {area("invoiceTo", "Invoice to")}
        <TextField label="GST number" name="pd-gst" maxLength={15} disabled={!canEdit} value={v.gstNo} onChange={(e) => setV({ ...v, gstNo: e.target.value.toUpperCase() })} />
        <TextField label="Phone for deliveries" name="pd-phone" maxLength={20} disabled={!canEdit} value={v.deliveryPhone} onChange={(e) => setV({ ...v, deliveryPhone: e.target.value })} />
      </div>
      {canEdit ? (
        <Button className="mt-4 w-fit" loading={pending} onClick={() => start(async () => onNotice(await savePoDetails(v)))}>
          Save details
        </Button>
      ) : (
        <p className="mt-3 text-small text-text-3">An Admin changes these.</p>
      )}
    </Panel>
  );
}
