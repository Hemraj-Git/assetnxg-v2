import { Suspense } from "react";
import { redirect } from "next/navigation";
import { isId } from "@/lib/form-actions";
import { requireField } from "../../../field-context";
import { FieldSkeleton } from "../../../field-skeleton";

// A purchase order's notice on the phone opens the request it is for (the
// phone has no purchase-order screen). RLS decides who can find it.
export default function PurchaseOrderLink({ params }: PageProps<"/mobile/purchases/po/[id]">) {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <Go params={params} />
    </Suspense>
  );
}

async function Go({ params }: Pick<PageProps<"/mobile/purchases/po/[id]">, "params">): Promise<never> {
  const { id } = await params;
  const { ctx, supabase } = await requireField({ next: `/mobile/purchases/po/${id}` });
  const { data } = isId(id)
    ? await supabase.from("purchase_orders").select("requisition_id").eq("organization_id", ctx.brand.id).eq("id", id).maybeSingle()
    : { data: null };
  return redirect(data ? `/mobile/purchases/${data.requisition_id}` : "/mobile/purchases");
}
