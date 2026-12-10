import { redirect } from "next/navigation";

// An older link to a purchase order for someone without the purchase-order
// page: the purchase file (owner, 10-12-2026) now serves everyone, and
// finds the purchase from the order's id.
export default async function OrderLink({ params }: PageProps<"/admin/procurement/order/[id]">) {
  const { id } = await params;
  redirect(`/admin/procurement/${encodeURIComponent(id)}`);
}
