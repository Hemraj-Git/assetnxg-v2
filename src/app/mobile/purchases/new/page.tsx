import type { Metadata } from "next";
import { Suspense } from "react";
import { ShoppingCart } from "lucide-react";
import { ButtonLink, EmptyState, ScreenHeader } from "@/components/field";
import { FreshOnVisit } from "@/components/fresh-on-visit";
import { formatDate } from "@/lib/dates";
import { isId } from "@/lib/form-actions";
import { currencySymbol } from "@/lib/money";
import { isEditable } from "@/lib/procurement";
import { loadRequisition } from "@/lib/requisitions-server";
import { requireField } from "../../field-context";
import { FieldSkeleton } from "../../field-skeleton";
import { PurchaseForm } from "./purchase-form";

export const metadata: Metadata = { title: "New purchase request" };

// A purchase request (FL1) on the phone: what is needed, why, by when, and
// the items with an estimate. ?edit=<id> changes a draft or a sent-back one.
export default function NewPurchasePage({ searchParams }: PageProps<"/mobile/purchases/new">) {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <NewPurchase searchParams={searchParams} />
    </Suspense>
  );
}

async function NewPurchase({ searchParams }: Pick<PageProps<"/mobile/purchases/new">, "searchParams">) {
  const query = await searchParams;
  const { ctx, supabase, role } = await requireField({ next: "/mobile/purchases/new" });
  const editId = typeof query.edit === "string" && isId(query.edit) ? query.edit : null;
  const [editing, org, me] = await Promise.all([
    editId ? loadRequisition(supabase, ctx.brand.id, editId) : Promise.resolve(null),
    supabase.from("organizations").select("currency, locale").eq("id", ctx.brand.id).maybeSingle(),
    supabase.from("memberships").select("department_id").eq("organization_id", ctx.brand.id).eq("user_id", ctx.user.id).maybeSingle(),
  ]);
  const usable = editing && editing.requesterId === ctx.user.id && isEditable(editing.status) ? editing : null;
  const blocked =
    role === "Guest" || !ctx.modules.includes("procurement")
      ? "This organisation doesn't take purchase requests through the app."
      : !editId && !me.data?.department_id
        ? "You aren't in a department yet. Ask an Admin to add you to one."
        : editId && !usable
          ? "It can't be changed now: it is with the approvers, or it isn't yours."
          : null;
  if (blocked) {
    return (
      <>
        <ScreenHeader title="Purchase request" backHref="/mobile/purchases" />
        <main className="flex-1 overflow-y-auto p-4">
          <EmptyState icon={ShoppingCart} title="Not available" action={<ButtonLink href="/mobile/purchases" block={false}>Back</ButtonLink>}>
            {blocked}
          </EmptyState>
        </main>
      </>
    );
  }
  return (
    <FreshOnVisit>
      <PurchaseForm
        currency={currencySymbol(org.data?.currency ?? "INR", org.data?.locale ?? "en-IN")}
        editing={
          usable
            ? {
                id: usable.id,
                code: usable.code,
                returned: usable.status === "returned",
                title: usable.title,
                justification: usable.justification ?? "",
                neededBy: usable.neededBy ? formatDate(usable.neededBy) : "",
                kind: usable.kind,
                items: usable.items.map((i) => ({
                  description: i.description,
                  specs: i.specs ?? "",
                  quantity: String(i.quantity),
                  unit: i.unit,
                  estUnitCost: i.estUnitCost ? String(i.estUnitCost) : "",
                  itemType: i.itemType,
                  // Not asked for (owner, 01-12-2026); an older request keeps its room.
                  roomId: i.roomId ?? undefined,
                })),
                urgent: usable.urgent,
                urgentBasis: usable.urgentBasis ?? "",
                urgentImpact: usable.urgentImpact ?? "",
              }
            : null
        }
      />
    </FreshOnVisit>
  );
}
