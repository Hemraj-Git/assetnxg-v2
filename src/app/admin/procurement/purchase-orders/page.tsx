import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireProcurementDesk } from "@/lib/auth";
import { formatDate, todayIso } from "@/lib/dates";
import { storedAssetFields } from "@/lib/categories";
import { isId } from "@/lib/form-actions";
import { currencySymbol } from "@/lib/money";
import { PO_STATUS_LABEL, REQUEST_KIND_LABEL, isOpenPo, type CheckHeading, type TermSection } from "@/lib/procurement";
import { earlierThan, readPlanParts, vendorScore } from "@/lib/payments";
import { loadDocumentChecks, loadEvaluations, loadPayments, loadSchedule } from "@/lib/payments-server";
import { loadPurchaseOrder, loadPurchaseOrders, type PoRow } from "@/lib/purchase-orders-server";
import { applyTableParams, formatCount, pageContaining, parseTableParams, type TableDefaults } from "@/lib/table-params";
import { PoView, type PoExtras } from "./po-view";

export const metadata: Metadata = { title: "Purchase orders" };

const PO_TABLE: TableDefaults = { sortable: ["code", "vendor", "total", "status", "raised"], sort: "raised", dir: "desc" };

const searchText = (p: PoRow) => [p.code, p.vendorName, p.requisitionCode, p.title, PO_STATUS_LABEL[p.status], REQUEST_KIND_LABEL[p.kind]].join(" ");
const sortValue = (p: PoRow, c: string) =>
  c === "code" ? p.code : c === "vendor" ? p.vendorName : c === "total" ? p.total : c === "status" ? PO_STATUS_LABEL[p.status] : c === "raised" ? p.createdAt : null;

// Purchase orders (owner's workflow, 24-11-2026): the Procurement Manager
// generates one from a fully approved requisition and sends it to Accounts;
// Accounts approves it; it goes to the vendor (the PDF); the Procurement
// Executive records the delivery (with photos), marks it received, adds the
// goods to the inventory (owner, 27-11-2026) and issues them to the requester.
export default async function PurchaseOrdersPage({ searchParams }: PageProps<"/admin/procurement/purchase-orders">) {
  const { ctx, supabase } = await requireProcurementDesk();
  const query = await searchParams;
  const [all, org] = await Promise.all([
    loadPurchaseOrders(supabase, ctx.brand.id),
    supabase.from("organizations").select("currency").eq("id", ctx.brand.id).maybeSingle(),
  ]);
  const view = query.view === "all" ? "all" : "open";
  const filtered = view === "all" ? all : all.filter((p) => isOpenPo(p.status));
  const fns = { searchText, sortValue };
  let params = parseTableParams(query, PO_TABLE);
  const wanted = typeof query.open === "string" && isId(query.open) ? query.open : null;
  // The purchase file (owner, 10-12-2026) shows the order with everything else.
  if (wanted) redirect(`/admin/procurement/${wanted}`);
  const page = wanted ? pageContaining(filtered, params, fns, (p) => p.id === wanted) : null;
  if (page) params = { ...params, page };
  const result = applyTableParams(filtered, params, fns);
  const isPm = ctx.roles.includes("procurement_manager");
  const canAct = isPm || ctx.roles.includes("procurement_executive");
  const sparesOn = ctx.modules.includes("spares");
  const none = Promise.resolve({ data: [] });
  const [templates, checks] = isPm
    ? await Promise.all([
        supabase.from("po_term_templates").select("id, section, name, body, is_default").eq("organization_id", ctx.brand.id).eq("active", true).order("name"),
        supabase.from("po_checklist_items").select("kind, heading, label").eq("organization_id", ctx.brand.id).eq("active", true).order("position"),
      ])
    : [{ data: [] }, { data: [] }];
  const [open, spares, categories, subCategories] = wanted
    ? await Promise.all([
        loadPurchaseOrder(supabase, ctx.brand.id, wanted),
        // Where received goods go: Spares & inventory, by category and
        // sub-category, with the sub-category's extra fields.
        canAct && sparesOn
          ? supabase.from("spares").select("id, code, name, sub_category_id, quantity, spec_values").eq("organization_id", ctx.brand.id).order("name")
          : none,
        canAct ? supabase.from("categories").select("id, name").eq("organization_id", ctx.brand.id).order("name") : none,
        canAct ? supabase.from("sub_categories").select("id, name, category_id, asset_fields").eq("organization_id", ctx.brand.id).order("name") : none,
      ])
    : [null, { data: [] }, { data: [] }, { data: [] }];
  const openCount = all.filter((p) => isOpenPo(p.status)).length;
  const noExtras: PoExtras = { schedule: [], payments: [], documents: [], evaluation: null, previous: null };
  const [extras, plans] = open
    ? await Promise.all([
        Promise.all([
          loadSchedule(supabase, ctx.brand.id, open.id),
          loadPayments(supabase, ctx.brand.id, open.id),
          loadDocumentChecks(supabase, open.id),
          loadEvaluations(supabase, ctx.brand.id, { vendorIds: [open.vendorId] }),
        ]).then(([schedule, payments, documents, evaluations]): PoExtras => {
          const score = vendorScore(earlierThan(evaluations, open.id).map((e) => e.ratings));
          return { schedule, payments, documents, evaluation: evaluations.find((e) => e.poId === open.id) ?? null, previous: score ? { average: score.average, count: score.count } : null };
        }),
        isPm
          ? supabase.from("payment_plan_templates").select("id, name, parts, is_default").eq("organization_id", ctx.brand.id).eq("active", true).order("name")
          : Promise.resolve({ data: [] }),
      ])
    : [noExtras, { data: [] }];

  return (
    <PageBody>
      <PageHeader
        title="Purchase orders"
        description={`${formatCount(openCount)} going ahead · ${formatCount(all.length)} in all`}
      />
      <PoView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        view={view}
        counts={{ open: openCount, all: all.length }}
        open={open}
        currency={currencySymbol(org.data?.currency ?? "INR")}
        timeZone={ctx.timeZone}
        canAct={canAct}
        isPm={isPm}
        today={formatDate(todayIso(ctx.timeZone))}
        receiptAccess={{ canRecord: canAct }}
        inventory={{
          categories: (categories.data ?? []).map((x) => ({ id: x.id, name: x.name })),
          subCategories: (subCategories.data ?? []).map((x) => ({
            id: x.id,
            name: x.name,
            categoryId: x.category_id,
            fields: storedAssetFields(x.asset_fields),
          })),
          items: (spares.data ?? []).map((x) => ({
            id: x.id,
            label: `${x.name} (${x.code})`,
            subCategoryId: x.sub_category_id,
            quantity: x.quantity,
            specValues: (x.spec_values ?? {}) as Record<string, unknown>,
          })),
        }}
        sparesOn={sparesOn}
        extras={extras}
        plans={(plans.data ?? []).map((p) => ({ id: p.id, name: p.name, parts: readPlanParts(p.parts), isDefault: p.is_default }))}
        me={ctx.user.id}
        todayIsoDate={todayIso(ctx.timeZone)}
        termChoices={{
          templates: (templates.data ?? []).map((t) => ({ id: t.id, section: t.section as TermSection, name: t.name, body: t.body, isDefault: t.is_default })),
          checks: (checks.data ?? []).map((c) => ({ kind: c.kind as "goods" | "service", heading: c.heading as CheckHeading, label: c.label })),
        }}
      />
    </PageBody>
  );
}
