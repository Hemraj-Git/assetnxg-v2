import { redirect } from "next/navigation";
import { requireProcurementStaff } from "@/lib/auth";
import { isId } from "@/lib/form-actions";

// A purchase order's notice for someone without the purchase-order page (a
// requester, an HOD): opens the requisition it is for. RLS decides who finds it.
export default async function OrderLink({ params }: PageProps<"/admin/procurement/order/[id]">) {
  const { id } = await params;
  const { ctx, supabase } = await requireProcurementStaff();
  const { data } = isId(id)
    ? await supabase.from("purchase_orders").select("requisition_id").eq("organization_id", ctx.brand.id).eq("id", id).maybeSingle()
    : { data: null };
  redirect(data ? `/admin/procurement/requisitions?view=all&open=${data.requisition_id}` : "/admin/procurement/requisitions");
}
