import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireRequisitionsDesk } from "@/lib/auth";
import { isId } from "@/lib/form-actions";
import { renderStamp } from "@/lib/render-stamp";
import { PaymentsList } from "./payments-list";

export const metadata: Metadata = { title: "Payments" };

// Payments (owner, 01-12-2026): the Procurement Manager asks for a part of a
// purchase order once it is due, the Dean and the Director approve it, and
// Accounts pays and records it. Procurement roles and Admins; RLS decides
// which. The list is kept in the browser (TanStack Query, /api/q/payments).
export default async function PaymentsPage({ searchParams }: PageProps<"/admin/procurement/payments">) {
  const { ctx } = await requireRequisitionsDesk();
  const query = await searchParams;
  const wanted = typeof query.open === "string" && isId(query.open) ? query.open : null;
  // Payments are shown and done on the purchase file (owner, 10-12-2026).
  if (wanted) redirect(`/admin/procurement/${wanted}`);
  return (
    <PaymentsList
      orgId={ctx.brand.id}
      timeZone={ctx.timeZone}
      isPm={ctx.roles.includes("procurement_manager")}
      isAccounts={ctx.roles.includes("accounts")}
      renderedAt={renderStamp()}
    />
  );
}
