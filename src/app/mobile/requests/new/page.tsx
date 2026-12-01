import type { Metadata } from "next";
import { Suspense } from "react";
import { Inbox } from "lucide-react";
import { ButtonLink, EmptyState, ScreenHeader } from "@/components/field";
import { FreshOnVisit } from "@/components/fresh-on-visit";
import { requireField } from "../../field-context";
import { FieldSkeleton } from "../../field-skeleton";
import { loadPlace, type FieldAsset, type FieldRoom } from "../../places";
import { NewRequestForm } from "./new-request-form";

export const metadata: Metadata = { title: "New request" };

// Report a problem (v1 NewRequestScreen, canvas "Request-New"): what kind,
// where, which equipment, how urgent (an asset's own priority decides that),
// what is wrong, and photos. From a scan the room (and asset) are filled in.
export default function NewRequestPage({ searchParams }: PageProps<"/mobile/requests/new">) {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <NewRequest searchParams={searchParams} />
    </Suspense>
  );
}

async function NewRequest({ searchParams }: Pick<PageProps<"/mobile/requests/new">, "searchParams">) {
  const query = await searchParams;
  const { ctx, supabase } = await requireField({ next: "/mobile/requests/new" });
  const kinds = (["maintenance", "housekeeping"] as const).filter((m) => ctx.modules.includes(m));
  if (kinds.length === 0) {
    return (
      <>
        <ScreenHeader title="New request" backHref="/mobile/requests" />
        <main className="flex-1 overflow-y-auto p-4">
          <EmptyState icon={Inbox} title="Requests aren't open here" action={<ButtonLink href="/mobile/scan" block={false}>Back</ButtonLink>}>
            This organisation doesn&apos;t take requests through the app. Tell the facility team.
          </EmptyState>
        </main>
      </>
    );
  }
  const roomRef = typeof query.room === "string" ? query.room : "";
  const assetRef = typeof query.asset === "string" ? query.asset : "";
  const room = roomRef ? ((await loadPlace(supabase, ctx.brand.id, "room", roomRef)) as FieldRoom | null) : null;
  const asset = assetRef ? ((await loadPlace(supabase, ctx.brand.id, "asset", assetRef)) as FieldAsset | null) : null;
  return (
    <FreshOnVisit>
      <NewRequestForm
        kinds={[...kinds]}
        room={room && room.kind === "room" ? { id: room.id, name: room.name, code: room.code, building: room.building, assets: room.assets } : null}
        asset={asset && asset.kind === "asset" ? { id: asset.id, priority: asset.priority } : null}
        backHref={room ? `/mobile/rooms/${room.id}` : "/mobile/requests"}
      />
    </FreshOnVisit>
  );
}
