import type { Metadata } from "next";
import Link from "next/link";
import { FreshOnVisit } from "@/components/fresh-on-visit";
import { BackLink, PageBody, PageHeader } from "@/components/shell/page-header";
import { FormMessage } from "@/components/ui/field";
import { requireInventory } from "@/lib/auth";
import { loadAssetRefs } from "../../assets/data";
import { SpareForm } from "../spare-form";

export const metadata: Metadata = { title: "Add spare" };

export default async function NewSparePage() {
  const { ctx, supabase } = await requireInventory();
  const refs = await loadAssetRefs(supabase, ctx.brand.id);

  return (
    <PageBody>
      <BackLink href="/admin/spares">Spares & inventory</BackLink>
      <PageHeader title="Add spare" description="What it is, how many you have and where they're kept." />
      {refs.subCategories.length > 0 ? (
        <FreshOnVisit>
          <SpareForm refs={refs} spare={null} canAddCategories={ctx.modules.includes("procurement")} />
        </FreshOnVisit>
      ) : (
        <FormMessage tone="error">
          Add at least one sub-category (<Link href="/admin/categories">Categories</Link>) first.
        </FormMessage>
      )}
    </PageBody>
  );
}
