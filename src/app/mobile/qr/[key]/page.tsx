import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SearchX } from "lucide-react";
import { ButtonLink, EmptyState, ScreenHeader } from "@/components/field";
import { requireField } from "../../field-context";
import { FieldSkeleton } from "../../field-skeleton";
import { loadPlace } from "../../places";

export const metadata: Metadata = { title: "Scanned code" };

// A scanned label (…/qr/<key>): the room's or the asset's screen.
export default function ScannedPage({ params }: PageProps<"/mobile/qr/[key]">) {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <Scanned params={params} />
    </Suspense>
  );
}

async function Scanned({ params }: Pick<PageProps<"/mobile/qr/[key]">, "params">) {
  const { key } = await params;
  const { ctx, supabase } = await requireField({ next: `/mobile/qr/${key}` });
  const room = await loadPlace(supabase, ctx.brand.id, "room", key);
  if (room) redirect(`/mobile/rooms/${room.id}`);
  const asset = await loadPlace(supabase, ctx.brand.id, "asset", key);
  if (asset) redirect(`/mobile/assets/${asset.id}`);
  return (
    <>
      <ScreenHeader kicker="Scanned code" title="Not recognised" backHref="/mobile/scan" />
      <main className="flex-1 overflow-y-auto p-4">
        <EmptyState icon={SearchX} title="We don't know this label" action={<ButtonLink href="/mobile/scan" block={false}>Scan again</ButtonLink>}>
          It may be from another site, or the item was removed. Try choosing the room or asset by hand.
        </EmptyState>
      </main>
    </>
  );
}
