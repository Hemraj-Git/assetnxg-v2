import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireAdmin } from "@/lib/auth";
import { loadPeopleAndDepartments } from "../data";
import { PeopleTabs } from "../people-tabs";
import { DesignationsView } from "./designations-view";

export const metadata: Metadata = { title: "Designations" };

// The client's list of job titles (owner, 26-11-2026). Each person can have
// one, chosen on the People tab; it gives no access.
export default async function DesignationsPage() {
  const { ctx, supabase } = await requireAdmin();
  const { designations } = await loadPeopleAndDepartments(supabase, ctx.brand.id, ctx.user.id, ctx.timeZone);

  return (
    <PageBody>
      <PageHeader
        title="People & departments"
        description={`${designations.length} ${designations.length === 1 ? "designation" : "designations"}`}
      />
      <PeopleTabs active="designations" />
      <DesignationsView designations={designations} />
    </PageBody>
  );
}
