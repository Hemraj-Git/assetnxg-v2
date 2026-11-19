import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Archive, Ban, Boxes, ChevronRight, CircleCheck, MapPin, SearchX, Wrench } from "lucide-react";
import { ButtonLink, Card, CardTitle, EmptyState, IdText, Pill, ScreenHeader, WorkStatusPill, type PillTone } from "@/components/field";
import { ASSET_STATUS_LABEL } from "@/lib/assets";
import { PRIORITY_LABEL } from "@/lib/categories";
import { requireField } from "../../field-context";
import { FieldSkeleton } from "../../field-skeleton";
import { loadPlace, type FieldAsset } from "../../places";

export const metadata: Metadata = { title: "Asset" };

const STATUS: Record<FieldAsset["status"], { tone: PillTone; icon: typeof Wrench }> = {
  operational: { tone: "success", icon: CircleCheck },
  under_maintenance: { tone: "warning", icon: Wrench },
  in_storage: { tone: "neutral", icon: Archive },
  retired: { tone: "muted", icon: Ban },
};

// A scanned asset (v1 AssetScreen, canvas "Scan-Asset"): its details, the
// open work on it that is mine, and "Report a breakdown".
export default function AssetPage({ params }: PageProps<"/mobile/assets/[ref]">) {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <Asset params={params} />
    </Suspense>
  );
}

async function Asset({ params }: Pick<PageProps<"/mobile/assets/[ref]">, "params">) {
  const { ref } = await params;
  const { ctx, supabase, role } = await requireField({ next: `/mobile/assets/${ref}` });
  const place = await loadPlace(supabase, ctx.brand.id, "asset", decodeURIComponent(ref));
  if (!place || place.kind !== "asset") {
    return (
      <>
        <ScreenHeader kicker="Scanned asset" title="Asset not found" backHref="/mobile/scan" />
        <main className="flex-1 overflow-y-auto p-4">
          <EmptyState icon={SearchX} title="We don't know this asset" action={<ButtonLink href="/mobile/pick?what=asset" block={false}>Pick it from the list</ButtonLink>}>
            The label may be old or from another site.
          </EmptyState>
        </main>
      </>
    );
  }
  const a = place as FieldAsset;
  const status = STATUS[a.status];
  // My open work on it (RLS: an assignee sees their own jobs).
  const work =
    role === "Technician" || role === "Housekeeping"
      ? ((
          await supabase
            .from("work_orders")
            .select("id, code, title, status")
            .eq("organization_id", ctx.brand.id)
            .eq("asset_id", a.id)
            .eq("assigned_to", ctx.user.id)
            .in("status", ["scheduled", "in_progress"])
        ).data ?? [])
      : [];

  return (
    <>
      <ScreenHeader kicker="Scanned asset" title={`${a.name} · ${a.code}`} backHref={`/mobile/rooms/${a.room.id}`} backLabel="Back to the room" />
      <main className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-4 [&>*]:shrink-0">
        <Card>
          <div className="flex items-start gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary-weak">
              <Boxes className="h-6 w-6 text-primary" strokeWidth={2} aria-hidden />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
              <span className="text-[19px] leading-tight font-bold">{a.name}</span>
              <IdText className="text-sm">{a.code}</IdText>
            </div>
            <Pill tone={status.tone} icon={status.icon}>
              {ASSET_STATUS_LABEL[a.status]}
            </Pill>
          </div>
          <div className="flex items-center gap-[7px] text-[15px] text-text-2">
            <MapPin className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden />
            {a.room.name} ({a.room.code}) · {a.room.building}
          </div>
          <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3">
            {[
              ["Model", a.model],
              ...(a.serial !== null ? [["Serial", a.serial]] : []),
              ["Priority", a.priority ? PRIORITY_LABEL[a.priority] : null],
            ].map(([k, v]) => (
              <div key={k} className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-sm text-text-2">{k}</dt>
                <dd className="m-0 text-base font-medium break-words">{v || "—"}</dd>
              </div>
            ))}
          </dl>
        </Card>

        {role === "Technician" || role === "Housekeeping" ? (
          <Card className="gap-0 py-2">
            <CardTitle as="h3" icon={Wrench}>
              Your open work here
            </CardTitle>
            {work.length === 0 ? (
              <p className="m-0 py-2 text-[15px] text-text-2">None assigned to you.</p>
            ) : (
              <ul className="m-0 mt-1 flex list-none flex-col p-0">
                {work.map((w) => (
                  <li key={w.id} className="border-b border-border last:border-b-0">
                    <Link href={`/mobile/jobs/${w.id}`} className="flex min-h-14 w-full items-center gap-2 py-2 text-left text-text no-underline">
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <IdText>{w.code ?? "Number pending"}</IdText>
                        <span className="text-base">{w.title}</span>
                      </span>
                      <WorkStatusPill value={w.status} />
                      <ChevronRight className="h-5 w-5 shrink-0 text-text-2" strokeWidth={2} aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : null}

        {a.status !== "retired" ? (
          <ButtonLink href={`/mobile/requests/new?room=${a.room.id}&asset=${a.id}`} icon={Wrench}>
            Report a breakdown for this asset
          </ButtonLink>
        ) : null}
      </main>
    </>
  );
}
