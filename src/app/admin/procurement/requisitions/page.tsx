import type { Metadata } from "next";
import { requireProcurementStaff } from "@/lib/auth";
import { formatCount } from "@/lib/table-params";
import { RequisitionsList } from "./requisitions-list";

export const metadata: Metadata = { title: "Requisitions" };

// Requisitions (owner's workflow, 24-11-2026): what departments need, and
// the approvals and selections waiting for me. For every staff member (owner,
// 02-12-2026) and Admins (21-11-2026); RLS shows each person only what they may see.
export default async function RequisitionsPage({ searchParams }: PageProps<"/admin/procurement/requisitions">) {
  const member = await requireProcurementStaff();
  return (
    <RequisitionsList
      member={member}
      query={await searchParams}
      title="Requisitions"
      describe={(counts, all) =>
        counts.waiting
          ? `${formatCount(counts.waiting)} waiting for your decision · ${formatCount(counts.open)} in progress`
          : `${formatCount(counts.open)} in progress · ${formatCount(all.length)} in all`
      }
    />
  );
}
