import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireAdminModule } from "@/lib/auth";
import { currencySymbol } from "@/lib/money";
import type { Route, Stage, StepLike } from "@/lib/procurement";
import { StepsView, type StepRow } from "./steps-view";

export const metadata: Metadata = { title: "Who approves what" };

// "Who approves what" (06 §B): the approval steps per route and stage, with
// amount bands, and the procurement rules. Admins only. A request takes a
// copy of the steps when it is sent, so changes apply to new requests.
export default async function ApprovalStepsPage() {
  const { ctx, supabase } = await requireAdminModule("procurement");
  const [steps, settings, org] = await Promise.all([
    supabase.from("approval_steps").select("*").eq("organization_id", ctx.brand.id).order("position"),
    supabase.from("procurement_settings").select("*").eq("organization_id", ctx.brand.id).maybeSingle(),
    supabase.from("organizations").select("currency").eq("id", ctx.brand.id).maybeSingle(),
  ]);
  if (steps.error) throw new Error(`Could not load the steps: ${steps.error.message}`);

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
  const rules = settings.data ?? { min_quotes: 2, approval_reminder_days: 2, one_approval_per_person: true, amount_includes_tax: true };

  return (
    <PageBody>
      <PageHeader
        title="Who approves what"
        description="The steps a requisition goes through, by amount. Requests already sent keep the steps they started with."
      />
      <StepsView
        steps={rows}
        currency={currencySymbol(org.data?.currency ?? "INR")}
        rules={{
          minQuotes: rules.min_quotes,
          reminderDays: rules.approval_reminder_days,
          onePerPerson: rules.one_approval_per_person,
          includesTax: rules.amount_includes_tax,
        }}
      />
    </PageBody>
  );
}
