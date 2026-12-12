import type { Metadata } from "next";
import { PageBody } from "@/components/shell/page-header";
import { requireProcurementStaff } from "@/lib/auth";
import { currencySymbol } from "@/lib/money";
import { NewRequestTask } from "../[ref]/tasks";

export const metadata: Metadata = { title: "New purchase request" };

// A new purchase request on its own page (owner, 10-12-2026).
export default async function NewRequestPage() {
  const { ctx, supabase } = await requireProcurementStaff();
  const org = await supabase.from("organizations").select("currency, locale").eq("id", ctx.brand.id).maybeSingle();
  return (
    <PageBody>
      <NewRequestTask currency={currencySymbol(org.data?.currency ?? "INR", org.data?.locale ?? "en-IN")} />
    </PageBody>
  );
}
