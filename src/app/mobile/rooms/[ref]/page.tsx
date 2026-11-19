import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchX } from "lucide-react";
import { ButtonLink, EmptyState, ScreenHeader } from "@/components/field";
import { formatTime } from "@/lib/dates";
import { timeAgo } from "@/lib/field";
import { requireField } from "../../field-context";
import { FieldSkeleton } from "../../field-skeleton";
import { loadPlace, type FieldRoom } from "../../places";
import { RoomView } from "./room-view";

export const metadata: Metadata = { title: "Room" };

// A scanned room (v1 RoomScreen, canvas "Scan-Room"): what it is and who used
// it last; check in with a purpose, or once in, check out or report a
// problem there. Its equipment opens each asset.
export default function RoomPage({ params }: PageProps<"/mobile/rooms/[ref]">) {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <Room params={params} />
    </Suspense>
  );
}

async function Room({ params }: Pick<PageProps<"/mobile/rooms/[ref]">, "params">) {
  const { ref } = await params;
  const { ctx, supabase } = await requireField({ next: `/mobile/rooms/${ref}` });
  const place = await loadPlace(supabase, ctx.brand.id, "room", decodeURIComponent(ref));
  if (!place || place.kind !== "room") {
    return (
      <>
        <ScreenHeader kicker="Scanned room" title="Room not found" backHref="/mobile/scan" />
        <main className="flex-1 overflow-y-auto p-4">
          <EmptyState icon={SearchX} title="We don't know this room" action={<ButtonLink href="/mobile/pick?what=room" block={false}>Pick it from the list</ButtonLink>}>
            The code may be old or from another site.
          </EmptyState>
        </main>
      </>
    );
  }
  const room = place as FieldRoom;
  // Checked in somewhere else?
  const open = await supabase
    .from("room_access_logs")
    .select("room_id, checked_in_at")
    .eq("organization_id", ctx.brand.id)
    .eq("user_id", ctx.user.id)
    .is("checked_out_at", null)
    .maybeSingle();
  const elsewhere = open.data && open.data.room_id !== room.id ? await loadPlace(supabase, ctx.brand.id, "room", open.data.room_id) : null;
  return (
    <RoomView
      room={room}
      since={room.mine ? formatTime(room.mine.since, ctx.timeZone) : null}
      lastUse={room.lastUse ? `${room.lastUse.name} · checked out ${timeAgo(room.lastUse.at, ctx.timeZone).toLowerCase()}` : null}
      elsewhere={elsewhere && elsewhere.kind === "room" ? { id: elsewhere.id, name: elsewhere.name } : null}
    />
  );
}
