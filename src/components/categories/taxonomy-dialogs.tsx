"use client";

import { useActionState, useState } from "react";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormMessage, SelectField, TextField, inputClass } from "@/components/ui/field";
import { MultiPicker } from "@/components/ui/multi-picker";
import { TemplateEditor } from "@/app/admin/templates/template-editor";
import {
  FIELD_TYPE_LABEL,
  MAX_ASSET_FIELDS,
  PRIORITY_LABEL,
  SLA_PRIORITIES,
  newFieldKey,
  type AssetField,
  type AssetFieldType,
  type SlaPriority,
  type SubCategoryNode,
} from "@/lib/categories";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { REPEAT_LABEL, type RepeatInterval } from "@/lib/templates";

// The category and sub-category popups: on the Admin's Categories page
// (everything), and in the procurement "Add to inventory" steps (owner,
// 27-11-2026: name, description and the extra fields; the SLA priority and
// checklists keep their defaults and an Admin sets them later).
//
// Each form stops its submit event at its own edge, so a popup can open
// over another dialog's form without submitting it.

/** What a save returns; the procurement popups also return the new row. */
export type TaxonomyResult = ActionState & {
  id?: string;
  name?: string;
  code?: string;
  description?: string | null;
  fields?: AssetField[];
  slaPriority?: SlaPriority | null;
  templateIds?: string[];
};
export type TaxonomySave = (prev: TaxonomyResult, formData: FormData) => Promise<TaxonomyResult>;

export type TemplateChoice = { id: string; title: string; kind: "pm" | "inspection"; repeats: RepeatInterval };

type CategoryLike = { id: string; name: string; code?: string | null; description?: string | null };

export function CategoryDialog({
  category,
  save,
  onClose,
  onDone,
  note,
}: {
  category: CategoryLike | null;
  save: TaxonomySave;
  onClose: () => void;
  onDone: (result: TaxonomyResult) => void;
  /** A line under the title, e.g. what happens next. */
  note?: string;
}) {
  const [state, action, pending] = useActionState(async (prev: TaxonomyResult, formData: FormData) => {
    const result = await save(prev, formData);
    if (result.success) onDone(result);
    return result;
  }, initialActionState as TaxonomyResult);

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <form action={action} noValidate className="contents" onSubmit={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle className="text-card-title">{category ? `Edit ${category.name}` : "Add category"}</DialogTitle>
            <DialogDescription>
              {note ??
                (category?.code ? `${category.code} (the code stays the same)` : "The code is made from the name, e.g. Electrical → ELEC.")}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <TextField label="Name" name="name" required maxLength={60} defaultValue={category?.name ?? ""} autoFocus />
            <TextField label="Description" name="description" optional maxLength={300} defaultValue={category?.description ?? ""} />
            {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={pending}>
              {category ? "Save" : "Add category"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type DraftField = AssetField & { unit: string | null };

export function SubCategoryDialog({
  sub,
  category,
  mode,
  templates = [],
  kinds = ["pm", "inspection"],
  save,
  onClose,
  onDone,
}: {
  sub: SubCategoryNode | null;
  category: CategoryLike;
  /** "procurement": name, description and extra fields only. */
  mode: "admin" | "procurement";
  templates?: TemplateChoice[];
  /** The checklist kinds this client has switched on (admin mode). */
  kinds?: readonly ("pm" | "inspection")[];
  save: TaxonomySave;
  onClose: () => void;
  onDone: (result: TaxonomyResult) => void;
}) {
  const [fields, setFields] = useState<DraftField[]>(sub?.assetFields ?? []);
  const [state, action, pending] = useActionState(async (prev: TaxonomyResult, formData: FormData) => {
    const result = await save(prev, formData);
    if (result.success) onDone(result);
    return result;
  }, initialActionState as TaxonomyResult);
  const admin = mode === "admin";
  // Templates: chosen from dropdowns; a new one can be made in a dialog
  // over this one and is chosen at once (owner, 10-12-2026).
  const [choices, setChoices] = useState<TemplateChoice[]>(templates);
  const [templateIds, setTemplateIds] = useState<string[]>(sub?.templateIds ?? []);
  const [making, setMaking] = useState<"pm" | "inspection" | null>(null);

  const update = (i: number, change: Partial<DraftField>) => setFields((list) => list.map((f, j) => (j === i ? { ...f, ...change } : f)));
  const move = (i: number, by: -1 | 1) =>
    setFields((list) => {
      const next = [...list];
      const [item] = next.splice(i, 1);
      next.splice(i + by, 0, item);
      return next;
    });

  const removedKeys = (sub?.assetFields ?? []).filter((f) => !fields.some((d) => d.key === f.key));

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <form action={action} noValidate className="contents" onSubmit={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle className="text-card-title">{sub ? `Edit ${sub.name}` : `Add a sub-category to ${category.name}`}</DialogTitle>
            <DialogDescription>
              {sub
                ? `${sub.code} (the code stays the same)`
                : admin
                  ? `The code is made from the name, e.g. ${category.code ?? "ELEC"}-LIGH.`
                  : "Name it, and list the extra details every item of this kind records. It is also used for assets; an Admin sets its repair priority and checklists on the Categories page."}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-5">
            {admin ? (
              <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
                <TextField label="Name" name="name" required maxLength={60} defaultValue={sub?.name ?? ""} placeholder="e.g. Split AC" />
                <SelectField
                  label="Default priority"
                  name="sla_priority"
                  defaultValue={sub?.slaPriority ?? ""}
                  options={[{ value: "", label: "None: requester chooses" }, ...SLA_PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))]}
                />
              </div>
            ) : (
              <TextField label="Name" name="name" required maxLength={60} defaultValue={sub?.name ?? ""} placeholder="e.g. Projectors" autoFocus />
            )}
            <TextField label="Description" name="description" optional maxLength={300} defaultValue={sub?.description ?? ""} />
            {admin && (
              <p className="-mt-2 text-small text-text-3">
                A request about an asset uses the asset&apos;s own priority; if it has none, this one; if neither, the person raising it
                chooses.
              </p>
            )}

            {admin && kinds.length > 0 && (
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-1 text-[13px] leading-[18px] font-medium">PM and inspection templates</legend>
                <p className="-mt-1 text-small text-text-3">
                  Assets of this kind are offered these checklists when they are added and when schedules start. Not chosen here =
                  &ldquo;Not scheduled&rdquo; never shows for them.
                </p>
                {templateIds.map((id) => (
                  <input key={id} type="hidden" name="template_ids" value={id} />
                ))}
                <div className="grid gap-4 sm:grid-cols-2">
                  {kinds.map((kind) => {
                    const list = choices.filter((t) => t.kind === kind);
                    const label = kind === "pm" ? "PM" : "inspection";
                    return (
                      <MultiPicker
                        key={kind}
                        id={`sub-templates-${kind}`}
                        label={kind === "pm" ? "PM templates" : "Inspection templates"}
                        options={list.map((t) => ({ value: t.id, label: t.title, hint: REPEAT_LABEL[t.repeats] }))}
                        value={templateIds.filter((id) => list.some((t) => t.id === id))}
                        onChange={(ids) => setTemplateIds((all) => [...all.filter((id) => !list.some((t) => t.id === id)), ...ids])}
                        placeholder={list.length ? "Choose…" : `No ${label} templates yet`}
                        searchPlaceholder={`Search ${label} templates`}
                        addLabel={`Add a new ${label} template`}
                        onAdd={() => setMaking(kind)}
                      />
                    );
                  })}
                </div>
              </fieldset>
            )}

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-[13px] leading-[18px] font-medium">{admin ? "Asset fields" : "Extra fields"}</legend>
              <p className="text-small text-text-3">
                Extra details every {admin ? "asset" : "item"} of this kind records, e.g. Capacity (Number, kVA) or Refrigerant (Text).
              </p>
              <input type="hidden" name="asset_fields" value={JSON.stringify(fields)} />

              {fields.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {fields.map((f, i) => (
                    <li
                      key={f.key}
                      className="grid grid-cols-[1fr_120px_96px_auto_auto] items-center gap-2 rounded-sm border border-border p-2 max-sm:grid-cols-2"
                    >
                      <input
                        aria-label={`Field ${i + 1} name`}
                        value={f.label}
                        maxLength={60}
                        placeholder="Field name"
                        onChange={(e) => update(i, { label: e.target.value })}
                        className={`${inputClass} h-8 max-sm:col-span-2`}
                      />
                      <select
                        aria-label={`Field ${i + 1} type`}
                        value={f.type}
                        onChange={(e) => {
                          const type = e.target.value as AssetFieldType;
                          update(i, type === "date" ? { type, unit: null } : { type });
                        }}
                        className={`${inputClass} h-8 cursor-pointer`}
                      >
                        {(Object.keys(FIELD_TYPE_LABEL) as AssetFieldType[]).map((t) => (
                          <option key={t} value={t}>
                            {FIELD_TYPE_LABEL[t]}
                          </option>
                        ))}
                      </select>
                      <input
                        aria-label={`Field ${i + 1} unit`}
                        value={f.unit ?? ""}
                        maxLength={20}
                        placeholder="Unit"
                        disabled={f.type === "date"}
                        onChange={(e) => update(i, { unit: e.target.value || null })}
                        className={`${inputClass} h-8`}
                      />
                      <label className="flex items-center gap-1.5 text-[12.5px] whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={f.required}
                          onChange={(e) => update(i, { required: e.target.checked })}
                          className="size-4 accent-(--color-primary)"
                        />
                        Required
                      </label>
                      <span className="flex items-center justify-end gap-0.5">
                        <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${f.label || "field"} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                          <ArrowUp aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Move ${f.label || "field"} down`}
                          disabled={i === fields.length - 1}
                          onClick={() => move(i, 1)}
                        >
                          <ArrowDown aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove ${f.label || "field"}`}
                          onClick={() => setFields((list) => list.filter((_, j) => j !== i))}
                        >
                          <X aria-hidden />
                        </Button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={fields.length >= MAX_ASSET_FIELDS}
                  onClick={() => setFields((list) => [...list, { key: newFieldKey(), label: "", type: "text", unit: null, required: false }])}
                >
                  <Plus aria-hidden /> Add field
                </Button>
              </div>
              {removedKeys.length > 0 && (
                <p className="text-small text-warning-ink">
                  Removing {removedKeys.map((f) => `“${f.label}”`).join(", ")} hides it on assets of this kind.
                </p>
              )}
            </fieldset>

            {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
          </div>

          <DialogFooter>
            <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={pending}>
              {sub ? "Save" : "Add sub-category"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      {making && (
        <Dialog open onOpenChange={(o) => !o && setMaking(null)}>
          <DialogContent size="lg">
            <DialogHeader>
              <DialogTitle className="text-card-title">New {making === "pm" ? "PM" : "inspection"} template</DialogTitle>
              <DialogDescription>It is saved to Checklist templates and chosen for this sub-category.</DialogDescription>
            </DialogHeader>
            <TemplateEditor
              kind={making}
              template={null}
              usedBy={[]}
              inline={{
                onCancel: () => setMaking(null),
                onSaved: (t) => {
                  const kind = t.kind === "pm" ? "pm" : "inspection";
                  setChoices((list) => [...list, { id: t.id, title: t.title, kind, repeats: t.repeats }]);
                  setTemplateIds((ids) => [...ids, t.id]);
                  setMaking(null);
                },
              }}
            />
          </DialogContent>
        </Dialog>
      )}
    </Dialog>
  );
}
