import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireAdminModule } from "@/lib/auth";
import { currencySymbol } from "@/lib/money";
import type { Route, Stage, StepLike } from "@/lib/procurement";
import { loadPeopleNames } from "@/lib/people-names";
import { roleSummary } from "@/lib/roles";
import { StepsView, type StepRow } from "./steps-view";

const COPY_ROLES = ["director", "accounts", "dean", "procurement_manager", "procurement_executive", "admin"] as const;

export const metadata: Metadata = { title: "Who approves what" };

// "Who approves what" (06 §B): the approval steps per route and stage, with
// amount bands, and the procurement rules. Admins only. A request takes a
// copy of the steps when it is sent, so changes apply to new requests.
export default async function ApprovalStepsPage() {
  const { ctx, supabase } = await requireAdminModule("procurement");
  const [steps, settings, org, members] = await Promise.all([
    supabase.from("approval_steps").select("*").eq("organization_id", ctx.brand.id).order("position"),
    supabase.from("procurement_settings").select("*").eq("organization_id", ctx.brand.id).maybeSingle(),
    supabase.from("organizations").select("currency, locale").eq("id", ctx.brand.id).maybeSingle(),
    supabase.from("memberships").select("user_id, roles").eq("organization_id", ctx.brand.id).eq("support_access", false),
  ]);
  if (steps.error) throw new Error(`Could not load the steps: ${steps.error.message}`);
  // Who can get a copy of each purchase order (the Director, the Head of
  // Accounts…): staff with a role that takes part in procurement.
  const people = (members.data ?? []).filter((m) => m.roles.some((r) => (COPY_ROLES as readonly string[]).includes(r)));
  const names = await loadPeopleNames(supabase, people.map((m) => m.user_id));
  const copyChoices = people
    .map((m) => ({ id: m.user_id, name: names.get(m.user_id) ?? "", roles: roleSummary(m.roles) }))
    .filter((p) => p.name && p.name !== "AssetNXG support")
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));

  const rows: StepRow[] = (steps.data ?? []).map((s) => ({
    id: s.id,
    route: s.route as Route,
    stage: s.stage as Stage,
    position: s.position,
    label: s.label,
    approverKind: s.approver_kind as StepLike["approverKind"],
    roles: s.roles,
    amountFrom: s.amount_from === null ? null : Number(s.amount_from),
    amountTo: s.amount_to === null ? null : Number(s.amount_to),
    active: s.active,
  }));
  const s = settings.data;

  return (
    <PageBody>
      <PageHeader
        title="Who approves what"
        description="The steps a requisition goes through, by amount. Requests already sent keep the steps they started with."
      />
      <StepsView
        steps={rows}
        currency={currencySymbol(org.data?.currency ?? "INR", org.data?.locale ?? "en-IN")}
        rules={{
          minQuotes: s?.min_quotes ?? 2,
          reminderDays: s?.approval_reminder_days ?? 2,
          onePerPerson: s?.one_approval_per_person ?? true,
          includesTax: s?.amount_includes_tax ?? true,
          poTerms: s?.po_terms ?? "",
          poAddress: s?.po_delivery_address ?? "",
          poCopies: s?.po_copy_user_ids ?? [],
          poPrefix: (s?.number_prefixes as Record<string, string> | null)?.purchase_order ?? "",
          poEnding: s?.po_number_ending ?? "",
        }}
        copyChoices={copyChoices}
      />
    </PageBody>
  );
}
