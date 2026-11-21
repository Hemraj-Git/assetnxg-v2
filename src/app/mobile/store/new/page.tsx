import type { Metadata } from "next";
import { Suspense } from "react";
import { Package } from "lucide-react";
import { ButtonLink, EmptyState, ScreenHeader } from "@/components/field";
import { loadStoreItems } from "@/lib/store-server";
import { requireField } from "../../field-context";
import { FieldSkeleton } from "../../field-skeleton";
import { StoreForm } from "./store-form";

export const metadata: Metadata = { title: "Ask the store" };

// A store request (FL7) on the phone: what it is for, by when, and the items
// from the store's list with how many.
export default function NewStoreRequestPage() {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <NewStoreRequest />
    </Suspense>
  );
}

async function NewStoreRequest() {
  const { ctx, supabase, role } = await requireField({ next: "/mobile/store/new" });
  const on = role !== "Guest" && ctx.modules.includes("procurement") && ctx.modules.includes("spares");
  const me = on ? await supabase.from("memberships").select("department_id").eq("organization_id", ctx.brand.id).eq("user_id", ctx.user.id).maybeSingle() : null;
  const items = on && me?.data?.department_id ? await loadStoreItems(supabase, ctx.brand.id) : [];
  const blocked = !on
    ? "This organisation doesn't take store requests through the app."
    : !me?.data?.department_id
      ? "You aren't in a department yet. Ask an Admin to add you to one."
      : items.length === 0
        ? "The store's list is empty."
        : null;
  if (blocked) {
    return (
      <>
        <ScreenHeader title="Ask the store" backHref="/mobile/store" />
        <main className="flex-1 overflow-y-auto p-4">
          <EmptyState icon={Package} title="Not available" action={<ButtonLink href="/mobile/store" block={false}>Back</ButtonLink>}>
            {blocked}
          </EmptyState>
        </main>
      </>
    );
  }
  return <StoreForm items={items} />;
}
