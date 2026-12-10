import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink, PageBody, PageHeader } from "@/components/shell/page-header";
import { requireAdmin } from "@/lib/auth";
import { formatDate, todayIso } from "@/lib/dates";
import { AssetForm } from "../../asset-form";
import { loadAsset, loadAssetRefs } from "../../data";

export const metadata: Metadata = { title: "Edit asset" };

// Params are read at request time, inside the admin layout's <Suspense>.
export default async function EditAssetPage({ params }: PageProps<"/admin/assets/[ref]/edit">) {
  const { ref } = await params;
  const { ctx, supabase } = await requireAdmin();
  const [asset, refs] = await Promise.all([loadAsset(supabase, ctx.brand.id, ref), loadAssetRefs(supabase, ctx.brand.id)]);
  if (!asset) notFound();
  const photo = asset.photoPath ? await supabase.storage.from("asset-photos").createSignedUrl(asset.photoPath, 3600) : null;

  return (
    <PageBody>
      <BackLink href={`/admin/assets/${encodeURIComponent(asset.code)}`}>{asset.code}</BackLink>
      <PageHeader title={`Edit ${asset.name}`} description={`${asset.code} · the number and QR code stay the same`} />
      <AssetForm
        refs={refs}
        asset={asset}
        photoUrl={photo?.data?.signedUrl ?? null}
        modules={ctx.modules}
        today={formatDate(todayIso(ctx.timeZone))}
        timeZone={ctx.timeZone}
      />
    </PageBody>
  );
}
