import { loadPaymentList } from "@/app/admin/procurement/payments/list-server";
import { deskAccess } from "@/lib/procurement";
import { apiRoute } from "@/lib/query/route";

// Payments: procurement roles and Admins with the module on (as
// requireRequisitionsDesk); RLS decides which payments.
export const GET = apiRoute(
  ({ ctx, supabase }) => loadPaymentList(supabase, ctx.brand.id, ctx.timeZone),
  ({ ctx }) => {
    const a = deskAccess(ctx.roles, ctx.modules);
    return ctx.modules.includes("procurement") && (a.procurement || a.admin);
  },
);
