import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireRequisitionsDesk } from "@/lib/auth";
import { readPlanParts } from "@/lib/payments";
import type { CheckHeading, TermSection } from "@/lib/procurement";
import { PoTermsView } from "./po-terms-view";

export const metadata: Metadata = { title: "PO terms" };

// PO terms (owner, 28-11-2026): the templates a purchase order's delivery
// terms, payment terms and terms and conditions start from, the checklists
// of what a vendor must provide with goods or a service (the SoMS PO), and
// the organisation's details printed on it.
export default async function PoTermsPage() {
  const { ctx, supabase } = await requireRequisitionsDesk();
  const [templates, checks, settings, plans] = await Promise.all([
    supabase.from("po_term_templates").select("id, section, name, body, is_default, active").eq("organization_id", ctx.brand.id).order("name"),
    supabase.from("po_checklist_items").select("id, kind, heading, label, position, default_on, active").eq("organization_id", ctx.brand.id).order("position"),
    supabase.from("procurement_settings").select("org_address, invoice_to_address, gst_no, delivery_phone").eq("organization_id", ctx.brand.id).maybeSingle(),
    supabase.from("payment_plan_templates").select("id, name, parts, is_default, active").eq("organization_id", ctx.brand.id).order("name"),
  ]);
  const isAdmin = ctx.roles.includes("admin");
  return (
    <PageBody>
      <PageHeader title="PO terms" description="What a purchase order starts with: its terms, what the vendor must provide, and your details on it." />
      <PoTermsView
        canEdit={isAdmin || ctx.roles.includes("procurement_manager")}
        isAdmin={isAdmin}
        templates={(templates.data ?? []).map((t) => ({ id: t.id, section: t.section as TermSection, name: t.name, body: t.body, isDefault: t.is_default, active: t.active }))}
        checks={(checks.data ?? []).map((c) => ({
          id: c.id,
          kind: c.kind as "goods" | "service",
          heading: c.heading as CheckHeading,
          label: c.label,
          position: c.position,
          defaultOn: c.default_on,
          active: c.active,
        }))}
        plans={(plans.data ?? []).map((p) => ({ id: p.id, name: p.name, parts: readPlanParts(p.parts), isDefault: p.is_default, active: p.active }))}
        details={{
          orgAddress: settings.data?.org_address ?? "",
          invoiceTo: settings.data?.invoice_to_address ?? "",
          gstNo: settings.data?.gst_no ?? "",
          deliveryPhone: settings.data?.delivery_phone ?? "",
        }}
      />
    </PageBody>
  );
}
