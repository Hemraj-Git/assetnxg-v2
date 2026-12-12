import "server-only";

import type { requireProcurementStaff } from "@/lib/auth";
import { storedAssetFields } from "@/lib/categories";
import { formatDate, todayIso } from "@/lib/dates";
import { isId } from "@/lib/form-actions";
import { currencySymbol } from "@/lib/money";
import { nextStep } from "@/lib/next-step";
import { earlierThan, readPlanParts, vendorScore, type PartDraft } from "@/lib/payments";
import { loadDocumentChecks, loadEvaluations, loadPayment, loadPayments, loadSchedule, type DocumentCheck, type Evaluation, type PaymentDetail, type PaymentRow } from "@/lib/payments-server";
import type { CheckHeading, TermSection } from "@/lib/procurement";
import { loadPurchaseOrder, type PoDetail } from "@/lib/purchase-orders-server";
import { loadRequisition, type RequisitionDetail } from "@/lib/requisitions-server";
import type { SchedulePart } from "@/lib/payments";
import type { InventoryChoices } from "@/app/admin/procurement/purchase-orders/receipts-section";

// The purchase file's data (owner, 10-12-2026): the requisition, its purchase
// order, payments, documents and the vendor's rating, loaded with the
// person's own session so RLS decides what they see.

type Member = Awaited<ReturnType<typeof requireProcurementStaff>>;
type Supabase = Member["supabase"];

export type { InventoryChoices } from "@/app/admin/procurement/purchase-orders/receipts-section";

export type PurchaseFileData = {
  req: RequisitionDetail;
  po: PoDetail | null;
  schedule: SchedulePart[];
  payments: PaymentRow[];
  /** Each payment request in full: approvals, payments made, files. */
  paymentDetails: PaymentDetail[];
  documents: DocumentCheck[];
  evaluation: Evaluation | null;
  previous: { average: number; count: number } | null;
  plans: { id: string; name: string; parts: PartDraft[]; isDefault: boolean }[];
  termChoices: {
    templates: { id: string; section: TermSection; name: string; body: string; isDefault: boolean }[];
    checks: { kind: "goods" | "service"; heading: CheckHeading; label: string }[];
  };
  inventory: InventoryChoices;
  vendors: { id: string; name: string }[];
  currency: string;
  me: string;
  timeZone: string;
  todayIso: string;
  today: string;
  roles: {
    isPm: boolean;
    canAct: boolean;
    isAccounts: boolean;
    showPayments: boolean;
    procurementDesk: boolean;
    sparesOn: boolean;
  };
  roleStep: ReturnType<typeof nextStep>;
};

/** The requisition a reference names: its number, a purchase order's number,
 *  or either's id (older links and alerts carry ids). Null when none, or
 *  RLS hides it. */
export async function resolvePurchaseRef(supabase: Supabase, orgId: string, ref: string): Promise<{ id: string; code: string } | null> {
  const r = decodeURIComponent(ref).trim();
  if (!r) return null;
  const key = isId(r) ? "id" : "code";
  const req = await supabase.from("requisitions").select("id, code").eq("organization_id", orgId).eq(key, r).maybeSingle();
  if (req.data) return req.data;
  let poId: string | null = null;
  const po = await supabase.from("purchase_orders").select("id").eq("organization_id", orgId).eq(key, r).maybeSingle();
  if (po.data) poId = po.data.id;
  else {
    // A payment request (an alert or an older link): its purchase order.
    const pay = await supabase.from("payment_requests").select("po_id").eq("organization_id", orgId).eq(key, r).maybeSingle();
    poId = pay.data?.po_id ?? null;
  }
  if (!poId) return null;
  const order = await supabase.from("purchase_orders").select("requisition_id").eq("organization_id", orgId).eq("id", poId).maybeSingle();
  if (!order.data?.requisition_id) return null;
  const via = await supabase.from("requisitions").select("id, code").eq("organization_id", orgId).eq("id", order.data.requisition_id).maybeSingle();
  return via.data ?? null;
}

export async function loadPurchaseFile(member: Member, requisitionId: string): Promise<PurchaseFileData | null> {
  const { ctx, supabase, access } = member;
  const org = ctx.brand.id;
  const isPm = ctx.roles.includes("procurement_manager");
  const canAct = isPm || ctx.roles.includes("procurement_executive");
  const sparesOn = ctx.modules.includes("spares");
  const showPayments = access.procurement || access.admin;
  const none = Promise.resolve({ data: [] as never[] });

  const [req, orgRow, vendors, settings] = await Promise.all([
    loadRequisition(supabase, org, requisitionId),
    supabase.from("organizations").select("currency, locale").eq("id", org).maybeSingle(),
    canAct ? supabase.from("vendors").select("id, name").eq("organization_id", org).order("name") : none,
    supabase.from("procurement_settings").select("min_quotes").eq("organization_id", org).maybeSingle(),
  ]);
  if (!req) return null;

  const poId = req.purchaseOrder?.id ?? null;
  const [po, schedule, payments, documents, plans, templates, checks, spares, categories, subCategories] = await Promise.all([
    poId ? loadPurchaseOrder(supabase, org, poId) : Promise.resolve(null),
    poId && showPayments ? loadSchedule(supabase, org, poId) : Promise.resolve([] as SchedulePart[]),
    poId && showPayments ? loadPayments(supabase, org, poId) : Promise.resolve([] as PaymentRow[]),
    poId ? loadDocumentChecks(supabase, poId) : Promise.resolve([] as DocumentCheck[]),
    isPm ? supabase.from("payment_plan_templates").select("id, name, parts, is_default").eq("organization_id", org).eq("active", true).order("name") : none,
    isPm ? supabase.from("po_term_templates").select("id, section, name, body, is_default").eq("organization_id", org).eq("active", true).order("name") : none,
    isPm ? supabase.from("po_checklist_items").select("kind, heading, label").eq("organization_id", org).eq("active", true).order("position") : none,
    canAct && sparesOn ? supabase.from("spares").select("id, code, name, sub_category_id, quantity, spec_values").eq("organization_id", org).order("name") : none,
    canAct ? supabase.from("categories").select("id, name").eq("organization_id", org).order("name") : none,
    canAct ? supabase.from("sub_categories").select("id, name, category_id, asset_fields").eq("organization_id", org).order("name") : none,
  ]);

  // The vendor's ratings: shown to the procurement roles and Admins.
  const paymentDetails = (await Promise.all(payments.map((p) => loadPayment(supabase, org, p.id, ctx.user.id)))).filter((p): p is PaymentDetail => p !== null);
  const forVendor = po && (canAct || access.admin || showPayments) ? await loadEvaluations(supabase, org, { vendorIds: [po.vendorId] }) : [];
  const score = po ? vendorScore(earlierThan(forVendor, po.id).map((e) => e.ratings)) : null;
  const today = todayIso(ctx.timeZone);
  const minQuotes = settings.data?.min_quotes ?? 2;

  return {
    req,
    po,
    schedule,
    payments,
    paymentDetails,
    documents,
    evaluation: po ? (forVendor.find((e) => e.poId === po.id) ?? null) : null,
    previous: score ? { average: score.average, count: score.count } : null,
    plans: (plans.data ?? []).map((p: { id: string; name: string; parts: unknown; is_default: boolean }) => ({ id: p.id, name: p.name, parts: readPlanParts(p.parts), isDefault: p.is_default })),
    termChoices: {
      templates: (templates.data ?? []).map((t: { id: string; section: string; name: string; body: string; is_default: boolean }) => ({
        id: t.id,
        section: t.section as TermSection,
        name: t.name,
        body: t.body,
        isDefault: t.is_default,
      })),
      checks: (checks.data ?? []).map((c: { kind: string; heading: string; label: string }) => ({ kind: c.kind as "goods" | "service", heading: c.heading as CheckHeading, label: c.label })),
    },
    inventory: {
      categories: (categories.data ?? []).map((x: { id: string; name: string }) => ({ id: x.id, name: x.name })),
      subCategories: (subCategories.data ?? []).map((x: { id: string; name: string; category_id: string; asset_fields: unknown }) => ({
        id: x.id,
        name: x.name,
        categoryId: x.category_id,
        fields: storedAssetFields(x.asset_fields),
      })),
      items: (spares.data ?? []).map((x: { id: string; code: string; name: string; sub_category_id: string; quantity: number; spec_values: unknown }) => ({
        id: x.id,
        label: `${x.name} (${x.code})`,
        subCategoryId: x.sub_category_id,
        quantity: x.quantity,
        specValues: (x.spec_values ?? {}) as Record<string, unknown>,
      })),
    },
    vendors: vendors.data ?? [],
    currency: currencySymbol(orgRow.data?.currency ?? "INR", orgRow.data?.locale ?? "en-IN"),
    me: ctx.user.id,
    timeZone: ctx.timeZone,
    todayIso: today,
    today: formatDate(today),
    roles: {
      isPm,
      canAct,
      isAccounts: ctx.roles.includes("accounts"),
      showPayments,
      procurementDesk: access.procurement,
      sparesOn,
    },
    roleStep: nextStep(req, { me: ctx.user.id, roles: ctx.roles, minQuotes }),
  };
}
