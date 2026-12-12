"use client";

import { useMoney } from "@/components/org-format";
import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";
import { FormProvider, useWatch } from "react-hook-form";
import { CircleAlert, Plus } from "lucide-react";
import { CategoryDialog, SubCategoryDialog } from "@/components/categories/taxonomy-dialogs";
import { addInventoryCategory, addInventorySubCategory } from "@/lib/receipt-actions";
import { Button } from "@/components/ui/button";
import { FormDate, FormSelect, FormText } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { TextField } from "@/components/ui/field";
import { specInputValue } from "@/lib/assets";
import { formatDate } from "@/lib/dates";
import { spareSchema, type SpareValues } from "@/lib/schemas/spare";
import { DEFAULT_MIN_STOCK } from "@/lib/spares";
import type { AssetRefs } from "../assets/data";
import { saveSpare } from "./actions";
import type { SpareRecord } from "./data";

// Add / edit a spare (02 "Add spare"): what it is, stock and storage,
// supplier and purchase, and the sub-category's specifications. One form,
// one save; the database checks everything again. Documents are attached on
// the spare's page once it exists.

export function SpareForm({
  refs: start,
  spare,
  canAddCategories = false,
}: {
  refs: AssetRefs;
  spare: SpareRecord | null;
  /** Add a category or sub-category here (owner, 10-12-2026: the inventory
   *  keepers do everything an Admin does in the inventory). */
  canAddCategories?: boolean;
}) {
  const { symbol } = useMoney();
  // Categories and sub-categories added here join the lists at once.
  const [added, setAdded] = useState<{ categories: AssetRefs["categories"]; subCategories: AssetRefs["subCategories"] }>({ categories: [], subCategories: [] });
  const [adding, setAdding] = useState<"category" | "sub" | null>(null);
  const refs = { ...start, categories: [...start.categories, ...added.categories], subCategories: [...start.subCategories, ...added.subCategories] };
  const startSub = spare ? refs.subCategories.find((s) => s.id === spare.subCategoryId) : undefined;
  const startRoom = spare?.roomId ? refs.rooms.find((r) => r.id === spare.roomId) : undefined;
  // The sub-category chosen, as of this render (for the rules).
  const liveSub = { id: startSub?.id ?? "" };

  const form = useZodForm<SpareValues>(
    // The rules see the sub-category's fields as chosen (React Hook Form
    // uses the latest render's resolver).
    spareSchema(() => refs.subCategories.find((x) => x.id === liveSub.id)?.fields ?? []),
    {
      name: spare?.name ?? "",
      categoryId: startSub?.categoryId ?? "",
      subId: startSub?.id ?? "",
      manufacturer: spare?.manufacturer ?? "",
      model: spare?.model ?? "",
      partNo: spare?.partNo ?? "",
      serialNo: spare?.serialNo ?? "",
      quantity: "0",
      minStock: spare?.minStock != null ? String(spare.minStock) : "",
      unitCost: spare?.unitCost != null ? String(spare.unitCost) : "",
      buildingId: startRoom?.buildingId ?? "",
      roomId: startRoom?.id ?? "",
      storageNote: spare?.storageNote ?? "",
      handlingNote: spare?.handlingNote ?? "",
      vendorId: spare?.vendorId ?? "",
      purchaseDate: formatDate(spare?.purchaseDate) || "",
      warrantyTill: formatDate(spare?.warrantyTill) || "",
      notes: spare?.notes ?? "",
      specs: Object.fromEntries((startSub?.fields ?? []).map((f) => [f.key, spare ? specInputValue(f, spare.specValues[f.key]) : ""])),
    },
  );
  const categoryId = useWatch({ control: form.control, name: "categoryId" });
  const subId = useWatch({ control: form.control, name: "subId" });
  const buildingId = useWatch({ control: form.control, name: "buildingId" });
  liveSub.id = subId;
  const setCategoryId = (v: string) => form.setValue("categoryId", v, { shouldDirty: true });
  const setSubId = (v: string) => form.setValue("subId", v, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });

  const subs = refs.subCategories.filter((s) => s.categoryId === categoryId);
  const sub = refs.subCategories.find((s) => s.id === subId);
  const rooms = refs.rooms.filter((r) => r.buildingId === buildingId);
  const campusName = new Map(refs.campuses.map((c) => [c.id, c.name]));

  const [pending, startSave] = useTransition();
  const submit = form.handleSubmit((v) =>
    startSave(async () => {
      form.clearErrors("root.server");
      // Saved: the action opens the spare's page.
      const r = await saveSpare(spare?.id ?? null, v);
      if (r?.error) form.setError("root.server", { message: r.error });
    }),
  );
  const serverError = form.formState.errors.root?.server?.message;

  return (
    <FormProvider {...form}>
    <form onSubmit={submit} noValidate className="flex max-w-[760px] flex-col gap-5">
      {serverError && (
        <div role="alert" className="flex gap-2 rounded-sm border border-danger/40 bg-danger-tint px-3 py-2 text-small text-danger-ink">
          <CircleAlert aria-hidden className="mt-0.5 size-4 flex-none" />
          <span>{serverError}</span>
        </div>
      )}

      <Group title="What it is">
        <FormText label="Spare name" name="name" required maxLength={120} placeholder="e.g. Compressor 1.5 Ton" />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormSelect
            label="Category"
            name="categoryId"
            onChange={() => form.setValue("subId", "")}
            options={[{ value: "", label: "Choose…" }, ...refs.categories.map((c) => ({ value: c.id, label: c.name }))]}
          />
          <FormSelect
            label="Sub-category"
            name="subId"
            disabled={!categoryId}
            options={[{ value: "", label: categoryId ? "Choose…" : "Choose a category first" }, ...subs.map((s) => ({ value: s.id, label: s.name }))]}
            help="It decides the specifications, and the asset's kind when deployed."
          />
        </div>
        {canAddCategories && (
          <div className="-mt-2 flex flex-wrap gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setAdding("category")}>
              <Plus aria-hidden /> Add a category
            </Button>
            {categoryId && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setAdding("sub")}>
                <Plus aria-hidden /> Add a sub-category
              </Button>
            )}
          </div>
        )}
        {adding === "category" && (
          <CategoryDialog
            category={null}
            save={addInventoryCategory}
            note="It is added to the categories and chosen for this item. Add its sub-category next."
            onClose={() => setAdding(null)}
            onDone={(r) => {
              setAdding(null);
              if (!r.id || !r.name) return;
              setAdded((a) => ({ ...a, categories: [...a.categories, { id: r.id!, name: r.name!, code: "" }] }));
              setCategoryId(r.id);
              setSubId("");
            }}
          />
        )}
        {adding === "sub" && categoryId && (
          <SubCategoryDialog
            sub={null}
            category={refs.categories.find((c) => c.id === categoryId) ?? { id: categoryId, name: "this category" }}
            mode="procurement"
            save={(v) => addInventorySubCategory(categoryId, v)}
            onClose={() => setAdding(null)}
            onDone={(r) => {
              setAdding(null);
              if (!r.id || !r.name) return;
              setAdded((a) => ({
                ...a,
                subCategories: [
                  ...a.subCategories,
                  { id: r.id!, name: r.name!, code: "", categoryId, slaPriority: null, fields: r.fields ?? [], templateIds: [] },
                ],
              }));
              setSubId(r.id);
            }}
          />
        )}
        <div className="grid gap-4 sm:grid-cols-4">
          <FormText label="Manufacturer" name="manufacturer" optional maxLength={80} />
          <FormText label="Model" name="model" optional maxLength={80} />
          <FormText label="Part number" name="partNo" optional maxLength={80} />
          <FormText label="Serial number" name="serialNo" optional maxLength={80} />
        </div>
      </Group>

      <Group title="Stock and storage">
        <div className="grid gap-4 sm:grid-cols-3">
          {spare ? (
            <TextField
              label="In stock"
              name="quantity_locked"
              disabled
              value={spare.quantity.toLocaleString("en-IN")}
              help="Change it with Adjust stock on the spare's page."
            />
          ) : (
            <FormText label="In stock now" name="quantity" inputMode="numeric" help="Recorded as the opening stock." />
          )}
          <FormText label="Minimum stock" name="minStock" optional inputMode="numeric" help={`At or below this it shows as low stock. Empty = ${DEFAULT_MIN_STOCK}.`} />
          <FormText label="Unit cost" name="unitCost" optional inputMode="decimal" suffix={symbol} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <FormSelect
            label="Store building"
            name="buildingId"
            optional
            onChange={() => form.setValue("roomId", "")}
            options={[
              { value: "", label: "Not recorded" },
              ...refs.buildings.map((b) => ({ value: b.id, label: `${b.name}${campusName.get(b.campusId) ? ` · ${campusName.get(b.campusId)}` : ""}` })),
            ]}
          />
          <FormSelect
            label="Store room"
            name="roomId"
            optional
            disabled={!buildingId}
            options={[{ value: "", label: buildingId ? "Choose…" : "Choose a building first" }, ...rooms.map((r) => ({ value: r.id, label: `${r.name} · ${r.code}` }))]}
          />
          <FormText label="Shelf or bin" name="storageNote" optional maxLength={120} placeholder="e.g. Rack B, shelf 3" />
        </div>
        <FormText label="Storage and handling" name="handlingNote" optional maxLength={500} placeholder="e.g. Keep dry; store upright" />
      </Group>

      <Group title="Supplier and purchase">
        <div className="grid gap-4 sm:grid-cols-3">
          <FormSelect
            label="Supplier"
            name="vendorId"
            optional
            options={[{ value: "", label: "Not recorded" }, ...refs.vendors.map((x) => ({ value: x.id, label: `${x.name} · ${x.code}` }))]}
            help={refs.vendors.length === 0 ? <>No vendors yet. <Link href="/admin/vendors">Add them in Vendors</Link>.</> : undefined}
          />
          <FormDate label="Purchase date" name="purchaseDate" optional />
          <FormDate label="Warranty until" name="warrantyTill" optional help="Carried to the asset as a warranty when deployed." />
        </div>
        <FormText label="Note" name="notes" optional maxLength={1000} />
      </Group>

      <Group title="Specifications">
        {!sub ? (
          <p className="text-small text-text-3">Choose a sub-category to see its fields.</p>
        ) : sub.fields.length === 0 ? (
          <p className="text-small text-text-3">
            {sub.name} has no extra fields. <Link href="/admin/categories">Add them in Categories</Link> if needed.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {sub.fields.map((f) =>
              f.type === "date" ? (
                <FormDate key={`${sub.id}-${f.key}`} label={f.label} name={`specs.${f.key}`} optional={!f.required} />
              ) : (
                <FormText
                  key={`${sub.id}-${f.key}`}
                  label={f.label}
                  name={`specs.${f.key}`}
                  optional={!f.required}
                  maxLength={200}
                  inputMode={f.type === "number" ? "decimal" : undefined}
                  suffix={f.unit ?? undefined}
                />
              ),
            )}
          </div>
        )}
      </Group>

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <Button type="button" variant="secondary" asChild>
          <Link href={spare ? `/admin/spares/${spare.code}` : "/admin/spares"}>Cancel</Link>
        </Button>
        <span className="flex-1" />
        <Button type="submit" loading={pending}>
          {spare ? "Save changes" : "Add spare"}
        </Button>
      </div>
      {!spare && <p className="text-small text-text-3">The number (INV-…) is given when you save. Attach documents on the spare&apos;s page next.</p>}
    </form>
    </FormProvider>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-4 rounded-md border border-border bg-surface p-5 max-sm:p-4">
      <legend className="sr-only">{title}</legend>
      <h2 className="text-card-title">{title}</h2>
      {children}
    </fieldset>
  );
}
