"use client";

import { useState, useTransition } from "react";
import { FormProvider, useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { FormRootError, FormSelect, FormText, useFieldError } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { inputClass } from "@/components/ui/field";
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
import type { ActionState } from "@/lib/form-actions";
import { categorySchema, subCategorySchema, type CategoryValues, type SubCategoryValues } from "@/lib/schemas/category";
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
export type CategorySave = (values: CategoryValues) => Promise<TaxonomyResult>;
export type SubCategorySave = (values: SubCategoryValues) => Promise<TaxonomyResult>;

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
  save: CategorySave;
  onClose: () => void;
  onDone: (result: TaxonomyResult) => void;
  /** A line under the title, e.g. what happens next. */
  note?: string;
}) {
  const form = useZodForm<CategoryValues>(categorySchema("category"), { name: category?.name ?? "", description: category?.description ?? "" });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await save(v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result);
    }),
  );

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <FormProvider {...form}>
        <form
          noValidate
          className="contents"
          onSubmit={(e) => {
            // Over another dialog's form: don't submit that one too.
            e.stopPropagation();
            void submit(e);
          }}
        >
          <DialogHeader>
            <DialogTitle className="text-card-title">{category ? `Edit ${category.name}` : "Add category"}</DialogTitle>
            <DialogDescription>
              {note ??
                (category?.code ? `${category.code} (the code stays the same)` : "The code is made from the name, e.g. Electrical → ELEC.")}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <FormText label="Name" name="name" required maxLength={60} autoFocus />
            <FormText label="Description" name="description" optional maxLength={300} />
            <FormRootError />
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
        </FormProvider>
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
  save: SubCategorySave;
  onClose: () => void;
  onDone: (result: TaxonomyResult) => void;
}) {
  const form = useZodForm<SubCategoryValues>(subCategorySchema, {
    name: sub?.name ?? "",
    description: sub?.description ?? "",
    slaPriority: sub?.slaPriority ?? "",
    fields: sub?.assetFields ?? [],
    templateIds: sub?.templateIds ?? [],
  });
  // keyName: each field has its own "key"; the list's row id is kept apart.
  const fieldList = useFieldArray({ control: form.control, name: "fields", keyName: "rowId" });
  const fields = (useWatch({ control: form.control, name: "fields" }) ?? []) as DraftField[];
  const templateIds = useWatch({ control: form.control, name: "templateIds" }) ?? [];
  const setTemplateIds = (next: (all: string[]) => string[]) => form.setValue("templateIds", next(form.getValues("templateIds")), { shouldDirty: true });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await save(v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result);
    }),
  );
  const admin = mode === "admin";
  // Templates: chosen from dropdowns; a new one can be made in a dialog
  // over this one and is chosen at once (owner, 10-12-2026).
  const [choices, setChoices] = useState<TemplateChoice[]>(templates);
  const [making, setMaking] = useState<"pm" | "inspection" | null>(null);

  const update = (i: number, change: Partial<DraftField>) => {
    for (const [k, val] of Object.entries(change)) form.setValue(`fields.${i}.${k}` as `fields.${number}.unit`, val as never, { shouldDirty: true });
  };
  const move = (i: number, by: -1 | 1) => fieldList.move(i, i + by);

  const removedKeys = (sub?.assetFields ?? []).filter((f) => !fields.some((d) => d.key === f.key));

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <FormProvider {...form}>
        <form
          noValidate
          className="contents"
          onSubmit={(e) => {
            // Over another dialog's form: don't submit that one too.
            e.stopPropagation();
            void submit(e);
          }}
        >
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
                <FormText label="Name" name="name" required maxLength={60} placeholder="e.g. Split AC" />
                <FormSelect
                  label="Default priority"
                  name="slaPriority"
                  options={[{ value: "", label: "None: requester chooses" }, ...SLA_PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))]}
                />
              </div>
            ) : (
              <FormText label="Name" name="name" required maxLength={60} placeholder="e.g. Projectors" autoFocus />
            )}
            <FormText label="Description" name="description" optional maxLength={300} />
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

              {fields.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {fieldList.fields.map((row, i) => {
                    const f = fields[i] ?? row;
                    return (
                    <li
                      key={row.rowId}
                      className="grid grid-cols-[1fr_120px_96px_auto_auto] items-center gap-2 rounded-sm border border-border p-2 max-sm:grid-cols-2"
                    >
                      <FieldLabel index={i} />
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
                          onClick={() => fieldList.remove(i)}
                        >
                          <X aria-hidden />
                        </Button>
                      </span>
                    </li>
                    );
                  })}
                </ul>
              )}

              <div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={fields.length >= MAX_ASSET_FIELDS}
                  onClick={() => fieldList.append({ key: newFieldKey(), label: "", type: "text", unit: null, required: false })}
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

            <FormRootError />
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
        </FormProvider>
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

/** A field's name, with its own problem under it (e.g. two with one name). */
function FieldLabel({ index }: { index: number }) {
  const { register } = useFormContext<SubCategoryValues>();
  const error = useFieldError(`fields.${index}.label`);
  return (
    <span className="flex min-w-0 flex-col gap-0.5 max-sm:col-span-2">
      <input
        aria-label={`Field ${index + 1} name`}
        maxLength={60}
        placeholder="Field name"
        aria-invalid={error ? true : undefined}
        className={`${inputClass} h-8`}
        {...register(`fields.${index}.label`)}
      />
      {error && <span className="text-xs font-medium text-danger">{error}</span>}
    </span>
  );
}
