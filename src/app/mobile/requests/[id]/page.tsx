import type { Metadata } from "next";
import { Suspense } from "react";
import { CircleCheck, Clock, MapPin, SearchX } from "lucide-react";
import { ButtonLink, Card, CardTitle, EmptyState, IdText, PriorityPill, RequestStatusPill, ScreenHeader, Timeline } from "@/components/field";
import { formatDate, formatTime } from "@/lib/dates";
import { evidenceSrc } from "@/lib/evidence";
import { requestSteps } from "@/lib/field-requests";
import { isId } from "@/lib/form-actions";
import { REQUEST_KIND_LABEL, slaBreached, slaText } from "@/lib/service-requests";
import { cn } from "cn";
import { requireField } from "../../field-context";
import { FieldSkeleton } from "../../field-skeleton";

export const metadata: Metadata = { title: "Request" };

// One request as its requester sees it (v1 RequestScreen and the success
// screen): its progress, deadline, where, what was said, photos.
export default function RequestPage({ params, searchParams }: PageProps<"/mobile/requests/[id]">) {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <Request params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Request({ params, searchParams }: Pick<PageProps<"/mobile/requests/[id]">, "params" | "searchParams">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const { ctx, supabase } = await requireField({ next: `/mobile/requests/${id}` });
  const { data: r } = isId(id)
    ? await supabase
        .from("service_requests")
        .select("id, code, title, description, kind, priority, status, due_at, created_at, resolved_at, closed_at, close_reason, room_id, asset_id, work_order_id, photo_paths")
        .eq("organization_id", ctx.brand.id)
        .eq("id", id)
        .maybeSingle()
    : { data: null };
  if (!r) {
    return (
      <>
        <ScreenHeader title="Request" backHref="/mobile/requests" />
        <main className="flex-1 overflow-y-auto p-4">
          <EmptyState icon={SearchX} title="Request not found" action={<ButtonLink href="/mobile/requests" block={false}>Back to requests</ButtonLink>}>
            It may belong to someone else.
          </EmptyState>
        </main>
      </>
    );
  }
  const [place, asset, job] = await Promise.all([
    supabase.rpc("field_place", { p_org: ctx.brand.id, p_kind: "room", p_ref: r.room_id }),
    r.asset_id ? supabase.rpc("field_place", { p_org: ctx.brand.id, p_kind: "asset", p_ref: r.asset_id }) : Promise.resolve({ data: null }),
    r.work_order_id ? supabase.from("work_orders").select("code").eq("id", r.work_order_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const room = place.data as { name: string; code: string; building: string } | null;
  const thing = asset.data as { name: string; code: string } | null;
  const now = new Date();
  const sla = slaText(r.due_at, r.status, now);
  const late = slaBreached(r.due_at, r.status, now);
  const fresh = query.new === "1";
  const note = typeof query.note === "string" ? query.note.slice(0, 300) : null;
  const when = (ts: string) => `${formatDate(ts, ctx.timeZone)} ${formatTime(ts, ctx.timeZone)}`;

  return (
    <>
      <ScreenHeader kicker={r.code} title={r.title} backHref="/mobile/requests" />
      <main className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-4 [&>*]:shrink-0">
        {fresh ? (
          <Card className="flex-row items-start gap-3 border-success-tint bg-success-tint">
            <CircleCheck className="mt-0.5 h-6 w-6 shrink-0 text-success" strokeWidth={2.25} aria-hidden />
            <div>
              <p className="m-0 text-base font-semibold text-success">Request sent · {r.code}</p>
              <p className="m-0 text-[15px] text-success">The facility team has been told. You can follow it here and on the bell.</p>
              {note ? <p className="m-0 mt-1 text-[15px] text-warning-ink">{note}</p> : null}
            </div>
          </Card>
        ) : null}

        <Card>
          <div className="flex flex-wrap items-center gap-2">
            <IdText>{r.code}</IdText>
            <span className="flex-1" />
            <RequestStatusPill value={r.status} />
            <PriorityPill value={r.priority} />
          </div>
          <h2 className="m-0 text-lg font-bold">{r.title}</h2>
          <p className="m-0 text-[17px] leading-relaxed whitespace-pre-line text-text-2">{r.description}</p>
          {room ? (
            <div className="flex items-center gap-[7px] text-[15px] text-text-2">
              <MapPin className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden />
              {thing ? `${thing.name} (${thing.code}) · ` : ""}
              {room.name} ({room.code}) · {room.building}
            </div>
          ) : null}
          <div className={cn("flex items-center gap-[7px] text-[15px]", late ? "font-semibold text-danger" : "text-text-2")}>
            <Clock className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden />
            {sla ? `${sla} · raised ${when(r.created_at)}` : `Raised ${when(r.created_at)} · ${REQUEST_KIND_LABEL[r.kind]}`}
          </div>
          {r.photo_paths.length ? (
            <div className="flex flex-wrap gap-2">
              {r.photo_paths.map((p) => (
                <a key={p} href={evidenceSrc(p)} target="_blank" rel="noreferrer" aria-label="Open the photo">
                  {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded photo behind a signed link */}
                  <img src={evidenceSrc(p)} alt="" className="h-20 w-20 rounded-[10px] object-cover" />
                </a>
              ))}
            </div>
          ) : null}
        </Card>

        <Card>
          <CardTitle>Progress</CardTitle>
          <Timeline
            label="Progress"
            steps={requestSteps({ status: r.status, hasJob: Boolean(r.work_order_id), jobCode: job.data?.code ?? null, closeReason: r.close_reason }).map((s) => ({
              ...s,
              detail:
                s.title === "Resolved" && r.resolved_at
                  ? when(r.resolved_at)
                  : s.title === "Closed" && r.closed_at
                    ? [s.detail, when(r.closed_at)].filter(Boolean).join(" · ")
                    : s.title === "Raised"
                      ? when(r.created_at)
                      : s.detail,
            }))}
          />
        </Card>

        <ButtonLink href="/mobile/requests" variant="secondary">
          See all my requests
        </ButtonLink>
      </main>
    </>
  );
}
