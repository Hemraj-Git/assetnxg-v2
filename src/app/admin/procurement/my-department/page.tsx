import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireProcurementStaff } from "@/lib/auth";
import { formatCount } from "@/lib/table-params";
import { RequisitionsList } from "../requisitions/requisitions-list";
import { departmentsUnder } from "../requisitions/requisitions-table";

export const metadata: Metadata = { title: "My department" };

// My department (owner, 02-12-2026): every requisition of the departments a
// person heads, and of those under them. Drafts stay their author's.
export default async function MyDepartmentPage({ searchParams }: PageProps<"/admin/procurement/my-department">) {
  const member = await requireProcurementStaff();
  const { ctx, supabase } = member;
  const { data } = await supabase.from("departments").select("id, parent_id, head_user_id").eq("organization_id", ctx.brand.id);
  const mine = departmentsUnder(data ?? [], ctx.user.id);
  if (mine.size === 0) notFound();
  return (
    <RequisitionsList
      member={member}
      query={await searchParams}
      title="My department"
      describe={(_counts, _all, shown) => `${formatCount(shown)} ${shown === 1 ? "requisition" : "requisitions"}`}
      only={{
        keep: (r) => mine.has(r.departmentId) && (r.status !== "draft" || r.requesterId === ctx.user.id),
        empty: "Your department hasn't raised a requisition yet.",
      }}
    />
  );
}
