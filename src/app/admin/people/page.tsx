import type { Metadata } from "next";
import { PageBody } from "@/components/shell/page-header";
import { requireAdmin } from "@/lib/auth";
import { renderStamp } from "@/lib/render-stamp";
import { roleGroupsFor } from "@/lib/roles";
import { PeopleList } from "./people-list";

export const metadata: Metadata = { title: "People" };

// Staff of this organisation: invite, designation, roles, department, remove
// (02 People). The list is kept in the browser (TanStack Query,
// /api/q/people); this page checks access, and `renderedAt` (new after each
// save's refresh) reloads it.
export default async function PeoplePage() {
  const { ctx } = await requireAdmin();
  return (
    <PageBody>
      <PeopleList orgId={ctx.brand.id} roleGroups={roleGroupsFor(ctx.modules)} timeZone={ctx.timeZone} renderedAt={renderStamp()} />
    </PageBody>
  );
}
