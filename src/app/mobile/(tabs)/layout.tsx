import { Suspense } from "react";
import { AppBar, BottomNav } from "@/components/field";
import { formatTime } from "@/lib/dates";
import { loadBell } from "@/lib/notifications-server";
import { requireField } from "../field-context";
import { FieldSkeleton } from "../field-skeleton";
import { LiveRefresh } from "../live-refresh";
import { CheckedInBanner } from "./checked-in-banner";
import { DoneToast } from "./done-toast";
import { OnlineBanner } from "./online-banner";

// The frame of the tab screens (v1 field app): top bar with the role and the
// bell, "Active in" while checked in to a room, the content, the bottom bar.
export default function TabsLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <Chrome>{children}</Chrome>
    </Suspense>
  );
}

async function Chrome({ children }: { children: React.ReactNode }) {
  const { ctx, supabase, role } = await requireField();
  const [bell, open, counts] = await Promise.all([
    loadBell(supabase, ctx.brand.id, ctx.user.id),
    supabase
      .from("room_access_logs")
      .select("checked_in_at, room_id")
      .eq("organization_id", ctx.brand.id)
      .eq("user_id", ctx.user.id)
      .is("checked_out_at", null)
      .maybeSingle(),
    openWorkCounts(supabase, ctx.brand.id, ctx.user.id),
  ]);
  const room = open.data ? await supabase.from("rooms").select("name").eq("id", open.data.room_id).maybeSingle() : null;

  return (
    <>
      <AppBar role={role} unread={bell.unread} />
      <OnlineBanner />
      {open.data && <CheckedInBanner room={room?.data?.name ?? "a room"} since={formatTime(open.data.checked_in_at, ctx.timeZone)} />}
      <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      <BottomNav role={role} badges={counts} />
      <DoneToast />
      <LiveRefresh userId={ctx.user.id} orgId={ctx.brand.id} />
    </>
  );
}

/** Open work per tab, for the badges on the bottom bar. */
async function openWorkCounts(supabase: Awaited<ReturnType<typeof requireField>>["supabase"], orgId: string, userId: string) {
  const [jobs, insp] = await Promise.all([
    supabase.from("work_orders").select("kind").eq("organization_id", orgId).eq("assigned_to", userId).in("status", ["scheduled", "in_progress"]),
    supabase.from("inspections").select("id").eq("organization_id", orgId).eq("assigned_to", userId).in("status", ["scheduled", "in_progress"]),
  ]);
  const list = jobs.data ?? [];
  return {
    Tasks: list.filter((j) => j.kind !== "housekeeping").length,
    Cleaning: list.filter((j) => j.kind === "housekeeping").length,
    Inspections: (insp.data ?? []).length,
  };
}
