import type { Metadata } from "next";
import Link from "next/link";
import { FreshOnVisit } from "@/components/fresh-on-visit";
import { BackLink, PageBody, PageHeader } from "@/components/shell/page-header";
import { FormMessage } from "@/components/ui/field";
import { requireAdmin } from "@/lib/auth";
import { formatDate, todayIso } from "@/lib/dates";
import { isId } from "@/lib/form-actions";
import { AssetForm, type AssetPrefill } from "../asset-form";
import { loadAssetRefs, loadWizardOptions } from "../data";

export const metadata: Metadata = { title: "Add asset" };

// Creating an asset also saves its warranty, AMC, schedules and documents in
// the same action; give it more than the platform's short default so a slow
// moment never cuts it off after the asset is saved (it then showed an error
// page instead of the new asset).
export const maxDuration = 60;

type ReceiptLine = {
  description: string;
  specs: string | null;
  unit_price: number;
  received_on: string;
  vendor_id: string;
  warranty_until: string | null;
  po_code: string;
  grn_code: string;
  remaining: number;
};

// ?receipt_line=<id>: equipment received on a purchase order (procurement
// 5.8): the form starts from it, and creating the asset links it and turns
// its warranty into a warranty contract.
export default async function NewAssetPage({ searchParams }: PageProps<"/admin/assets/new">) {
  const { ctx, supabase } = await requireAdmin();
  const query = await searchParams;
  const lineId = typeof query.receipt_line === "string" && isId(query.receipt_line) ? query.receipt_line : null;
  const today = todayIso(ctx.timeZone);
  const [refs, line, options] = await Promise.all([
    loadAssetRefs(supabase, ctx.brand.id),
    lineId ? supabase.rpc("receipt_line_for_asset", { p_org: ctx.brand.id, p_line: lineId }) : Promise.resolve({ data: null }),
    loadWizardOptions(supabase, ctx.brand.id, today),
  ]);
  const ready = refs.rooms.length > 0 && refs.subCategories.length > 0;
  const received = (line.data as ReceiptLine | null) ?? null;
  const prefill: AssetPrefill | undefined = received
    ? {
        name: received.description.slice(0, 120),
        model: received.specs ? received.specs.slice(0, 80) : null,
        price: Number(received.unit_price),
        purchaseDate: received.received_on,
        purchasedFromId: received.vendor_id,
        notes: `From ${received.po_code} · ${received.grn_code}`,
      }
    : undefined;

  return (
    <PageBody>
      <BackLink href="/admin/assets">Assets</BackLink>
      <PageHeader title="Add asset" description="Short steps: what, where, specifications, then its warranty, maintenance and documents. Nothing is saved until you create it." />
      {lineId && !received && (
        <FormMessage tone="error">That received item can&apos;t be registered from here (it may already be done). You can still add the asset by hand.</FormMessage>
      )}
      {received && received.remaining <= 0 && (
        <FormMessage tone="error">Everything on {received.grn_code} for this item is already registered as assets.</FormMessage>
      )}
      {received && received.remaining > 0 && (
        <FormMessage tone="success">
          Registering equipment received on {received.grn_code} ({received.po_code}): {received.remaining} still to register. Choose its category and room.
          {received.warranty_until ? ` Its warranty to ${formatDate(received.warranty_until)} is recorded as a warranty contract when you create it.` : ""}
        </FormMessage>
      )}
      {ready ? (
        <FreshOnVisit>
          <AssetForm
            refs={refs}
            asset={null}
            prefill={received && received.remaining > 0 ? prefill : undefined}
            receiptLine={received && received.remaining > 0 ? lineId! : undefined}
            options={options}
            modules={ctx.modules}
            today={formatDate(today)}
            timeZone={ctx.timeZone}
          />
        </FreshOnVisit>
      ) : (
        <FormMessage tone="error">
          Add at least one room (<Link href="/admin/locations">Locations</Link>) and one sub-category (
          <Link href="/admin/categories">Categories</Link>) first.
        </FormMessage>
      )}
    </PageBody>
  );
}
