"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FormProvider } from "react-hook-form";
import { FormCheckList, FormRootError, FormText } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { bankTyped, vendorSchema, type VendorValues } from "@/lib/schemas/vendor";
import type { ColumnDef } from "@tanstack/react-table";
import { Eye, Pencil, Plus, Trash2, Truck } from "lucide-react";
import { BankFields } from "./bank-fields";
import { replaceQuery } from "@/lib/use-url-query";
import { DataTable } from "@/components/data-table/data-table";
import { TableMessage } from "@/components/data-table/table-message";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DetailDrawer,
  DrawerBody,
  DrawerFacts,
  DrawerFooter,
  DrawerHeader,
  DrawerSection,
} from "@/components/ui/detail-drawer";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { inputClass } from "@/components/ui/field";
import { NoticeToast } from "@/components/ui/notice-toast";
import { KIND_LABEL } from "@/lib/contracts";
import { formatDate } from "@/lib/dates";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { ContractStateChip } from "../contracts/contract-chip";
import type { TableParams } from "@/lib/table-params";
import { deleteVendor, saveVendor } from "./actions";
import type { CategoryOption } from "./data";
import { VENDORS_TABLE, type VendorRow } from "./vendors-table";
import { VendorEvaluations } from "./vendor-evaluations";

export function VendorsView({
  rows,
  total,
  params,
  everyone,
  category,
  categories,
  inBrowser = false,
}: {
  rows: VendorRow[];
  total: number;
  params: TableParams;
  everyone: number;
  category: string | null;
  categories: CategoryOption[];
  /** Every vendor is in the browser (TanStack Query). */
  inBrowser?: boolean;
}) {
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ vendor: VendorRow | null } | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<ActionState>(initialActionState);
  const [busy, startTransition] = useTransition();

  const index = rows.findIndex((r) => r.id === openId);
  const open = index >= 0 ? rows[index] : null;
  const deleting = rows.find((r) => r.id === deleteId) ?? null;

  function setCategory(value: string) {
    const next = new URLSearchParams(window.location.search);
    if (value) next.set("category", value);
    else next.delete("category");
    next.delete("page");
    if (inBrowser) return replaceQuery(next);
    const qs = next.toString();
    startTransition(() => router.replace(`${window.location.pathname}${qs ? `?${qs}` : ""}`, { scroll: false }));
  }

  const columns: ColumnDef<VendorRow, unknown>[] = [
    {
      id: "code",
      header: "Number",
      meta: { priority: 0, sticky: true },
      cell: ({ row }) => <span className="id">{row.original.code}</span>,
    },
    {
      id: "name",
      header: "Name",
      meta: { priority: 0 },
      cell: ({ row }) => <span className="block max-w-[260px] truncate font-medium">{row.original.name}</span>,
    },
    {
      id: "supplies",
      header: "Supplies",
      meta: { priority: 2 },
      cell: ({ row }) => (
        <span className="block max-w-[240px] truncate text-text-2">{row.original.supplies.join(", ") || "—"}</span>
      ),
    },
    {
      id: "contact",
      header: "Contact",
      meta: { priority: 1 },
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate">{row.original.contactPerson ?? "—"}</span>
          {row.original.phone && <span className="truncate text-small text-text-3 tabular-nums">{row.original.phone}</span>}
        </span>
      ),
    },
  ];

  return (
    <>
      <NoticeToast notice={notice} />

      <DataTable
        id="vendors"
        noun={{ one: "vendor", many: "vendors" }}
        columns={columns}
        rows={rows}
        total={total}
        getRowId={(r) => r.id}
        params={params}
        defaults={VENDORS_TABLE}
        searchPlaceholder="Search by name, number, what they supply or contact"
        inBrowser={inBrowser}
        openRowId={openId}
        onOpenRow={(r) => setOpenId((cur) => (cur === r.id ? null : r.id))}
        empty={
          everyone === 0 ? (
            <TableMessage
              icon={Truck}
              actions={
                <Button onClick={() => setEditing({ vendor: null })}>
                  <Plus aria-hidden /> Add vendor
                </Button>
              }
            >
              No vendors yet. Add the companies you buy from and the ones that service your assets.
            </TableMessage>
          ) : undefined
        }
        toolbar={
          <>
            {categories.length > 0 && (
              <>
                <label className="sr-only" htmlFor="vendors-category">
                  Supplies
                </label>
                <select
                  id="vendors-category"
                  value={category ?? ""}
                  onChange={(e) => setCategory(e.target.value)}
                  className={`${inputClass} h-8 w-auto max-w-56 cursor-pointer pr-8 text-[13px]`}
                >
                  <option value="">All categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </>
            )}
            <Button onClick={() => setEditing({ vendor: null })}>
              <Plus aria-hidden /> Add vendor
            </Button>
          </>
        }
        rowMenu={(r) => (
          <>
            <DropdownMenuItem onSelect={() => setOpenId(r.id)}>
              <Eye aria-hidden /> Open details
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setEditing({ vendor: r })}>
              <Pencil aria-hidden /> Edit
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => setDeleteId(r.id)}>
              <Trash2 aria-hidden /> Delete…
            </DropdownMenuItem>
          </>
        )}
        renderCard={(r) => (
          <span className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-1">
            <span className="id text-text-3">{r.code}</span>
            <span />
            <span className="col-span-2 text-sm font-medium">{r.name}</span>
            <span className="col-span-2 truncate text-small text-text-2">
              {[r.supplies.join(", "), r.contactPerson, r.phone].filter(Boolean).join(" · ")}
            </span>
          </span>
        )}
      />

      <DetailDrawer open={open !== null} onOpenChange={(o) => !o && setOpenId(null)} width={480}>
        {open && (
          <>
            <DrawerHeader
              id={open.code}
              title={open.name}
              actions={
                <>
                  <Button onClick={() => setEditing({ vendor: open })}>
                    <Pencil aria-hidden /> Edit
                  </Button>
                  <Button variant="ghost" onClick={() => setDeleteId(open.id)}>
                    <Trash2 aria-hidden /> Delete
                  </Button>
                </>
              }
            />
            <DrawerBody>
              <DrawerSection title="Contact">
                <DrawerFacts
                  items={[
                    { label: "Contact person", value: open.contactPerson ?? "—" },
                    { label: "Phone", value: open.phone ? <a href={`tel:${open.phone.replace(/\s/g, "")}`}>{open.phone}</a> : "—" },
                    { label: "Email", value: open.email ? <a href={`mailto:${open.email}`}>{open.email}</a> : "—" },
                    { label: "Address", value: open.address ?? "—" },
                    { label: "GSTIN", value: open.gstin ?? "—" },
                    { label: "Alternative phone", value: open.altPhone ?? "—" },
                    { label: "Bank details", value: open.bankDetails ? <span className="whitespace-pre-line">{open.bankDetails}</span> : "—" },
                    { label: "Supplies", value: open.supplies.join(", ") || "—" },
                  ]}
                />
              </DrawerSection>
              <DrawerSection title={`Evaluations (${open.evaluations.length})`}>
                <VendorEvaluations list={open.evaluations} />
              </DrawerSection>
              <DrawerSection title={`Warranty and AMC contracts (${open.contracts.length})`}>
                {open.contracts.length === 0 ? (
                  <p className="text-small text-text-2">
                    None yet. Add one on <Link href="/admin/contracts">Warranty &amp; AMC</Link>.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {open.contracts.map((c) => (
                      <li key={c.code} className="flex items-start justify-between gap-2 text-cell">
                        <span className="flex min-w-0 flex-col">
                          <span>
                            <span className="id">{c.code}</span> · {KIND_LABEL[c.kind]}
                          </span>
                          <span className="text-small text-text-3 tabular-nums">
                            {formatDate(c.startsOn)} – {formatDate(c.endsOn)} · {c.assets} {c.assets === 1 ? "asset" : "assets"}
                          </span>
                        </span>
                        <ContractStateChip state={c.state} />
                      </li>
                    ))}
                  </ul>
                )}
              </DrawerSection>
            </DrawerBody>
            <DrawerFooter
              position={`${index + 1} of ${rows.length} on this page`}
              onPrevious={index > 0 ? () => setOpenId(rows[index - 1].id) : undefined}
              onNext={index < rows.length - 1 ? () => setOpenId(rows[index + 1].id) : undefined}
            />
          </>
        )}
      </DetailDrawer>

      {editing && (
        <VendorDialog
          key={editing.vendor?.id ?? "new"}
          vendor={editing.vendor}
          categories={categories}
          onClose={() => setEditing(null)}
          onDone={(message) => {
            setEditing(null);
            setNotice({ error: null, success: message });
          }}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleteId(null)}
        title={`Delete ${deleting?.name ?? "this vendor"}?`}
        description="This can't be undone. Vendors linked to assets, contracts, spares or jobs can't be deleted once those are in use."
        confirmLabel="Delete vendor"
        typeToConfirm={deleting?.code}
        pending={busy}
        onConfirm={() => {
          const id = deleteId;
          if (!id) return;
          startTransition(async () => {
            const result = await deleteVendor(id);
            setNotice(result);
            setDeleteId(null);
            if (!result.error && openId === id) setOpenId(null);
          });
        }}
      />
    </>
  );
}

/** Add or edit a vendor. Also opened from the asset wizard, which gets the
 *  new vendor back (onCreated) to select it without leaving the wizard. */
export function VendorDialog({
  vendor,
  categories,
  onClose,
  onDone,
  onCreated,
}: {
  vendor: VendorRow | null;
  categories: CategoryOption[];
  onClose: () => void;
  onDone: (message: string) => void;
  onCreated?: (vendor: { id: string; code: string; name: string }) => void;
}) {
  const form = useZodForm<VendorValues>(vendorSchema, {
    name: vendor?.name ?? "",
    contactPerson: vendor?.contactPerson ?? "",
    phone: vendor?.phone ?? "",
    email: vendor?.email ?? "",
    address: vendor?.address ?? "",
    gstin: vendor?.gstin ?? "",
    altPhone: vendor?.altPhone ?? "",
    categoryIds: vendor?.categoryIds ?? [],
    bank: bankTyped(vendor?.bank ?? null),
  });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await saveVendor(vendor?.id ?? null, v);
      if (result.vendor) onCreated?.(result.vendor);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result.success ?? "Saved.");
    }),
  );

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <FormProvider {...form}>
          {/* Opened inside another form (the asset wizard): keep the submit to this one. */}
          <form
            noValidate
            className="contents"
            onSubmit={(e) => {
              e.stopPropagation();
              void submit(e);
            }}
          >
            <DialogHeader>
              <DialogTitle className="text-card-title">{vendor ? `Edit ${vendor.name}` : "Add vendor"}</DialogTitle>
              <DialogDescription>{vendor ? vendor.code : "The number (VND-…) is given when you save."}</DialogDescription>
            </DialogHeader>

            <div className="flex flex-col gap-5">
              <FormText label="Name" name="name" required maxLength={120} />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormText label="Contact person" name="contactPerson" optional maxLength={120} />
                <FormText label="Phone" name="phone" type="tel" optional maxLength={20} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormText label="Email" name="email" type="email" optional maxLength={254} />
                <FormText label="Address" name="address" optional maxLength={300} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormText label="GSTIN" name="gstin" optional maxLength={15} help="Printed on the purchase order." />
                <FormText label="Alternative phone" name="altPhone" type="tel" optional maxLength={20} />
              </div>
              <BankFields hadNote={Boolean(vendor?.bank?.note)} />

              <FormCheckList
                name="categoryIds"
                boxed
                className="max-h-56 overflow-y-auto"
                legend={
                  <>
                    Supplies <span className="text-xs font-normal text-text-3">(optional)</span>
                  </>
                }
                options={categories.map((c) => ({ value: c.id, label: c.name, description: c.code }))}
                empty={
                  <p className="text-small text-text-3">
                    Add <Link href="/admin/categories">categories</Link> first to say what this vendor supplies or services.
                  </p>
                }
              />

              <FormRootError />
            </div>

            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={pending}>
                {vendor ? "Save" : "Add vendor"}
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
