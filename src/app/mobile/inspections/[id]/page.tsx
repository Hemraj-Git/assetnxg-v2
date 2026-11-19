import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchX } from "lucide-react";
import { ButtonLink, EmptyState, ScreenHeader } from "@/components/field";
import { todayIso } from "@/lib/dates";
import { TAB_HREF } from "@/lib/field";
import { isId } from "@/lib/form-actions";
import { readAnswers, readCheckpoints } from "@/lib/inspections";
import { requireField } from "../../field-context";
import { FieldSkeleton } from "../../field-skeleton";
import { placeText } from "../../jobs/data";
import { ConductForm } from "./conduct-form";

export const metadata: Metadata = { title: "Inspection" };

// One inspection on the phone (v1 field app, InspectionScreen): start photo
// → checkpoints → remarks → end photo → submit. A finished one opens as its
// report. Its own address (07 lesson 10).
export default function InspectionPage({ params }: PageProps<"/mobile/inspections/[id]">) {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <Inspection params={params} />
    </Suspense>
  );
}

async function Inspection({ params }: Pick<PageProps<"/mobile/inspections/[id]">, "params">) {
  const { id } = await params;
  const { ctx, supabase } = await requireField({ next: `/mobile/inspections/${id}` });
  const back = TAB_HREF.Inspections;
  const { data: i } = isId(id)
    ? await supabase
        .from("inspections")
        .select("id, code, title, status, result, due_on, repeats, completed_at, instructions, remarks, checklist, responses, start_photo, end_photo, asset_id, room_id, assigned_to, corrective_job_id")
        .eq("organization_id", ctx.brand.id)
        .eq("id", id)
        .maybeSingle()
    : { data: null };
  if (!i || i.assigned_to !== ctx.user.id) {
    return (
      <>
        <ScreenHeader title="Inspection" backHref={back} />
        <main className="flex-1 overflow-y-auto p-4">
          <EmptyState icon={SearchX} title="Inspection not found" action={<ButtonLink href={back} block={false}>Back to inspections</ButtonLink>}>
            It may have been reassigned or removed.
          </EmptyState>
        </main>
      </>
    );
  }
  const asset = i.asset_id ? await supabase.from("assets").select("name, code, model, room_id").eq("id", i.asset_id).maybeSingle() : { data: null };
  const roomId = i.room_id ?? asset.data?.room_id ?? null;
  const room = roomId ? await supabase.from("rooms").select("name, code, building_id").eq("id", roomId).maybeSingle() : { data: null };
  const building = room.data ? await supabase.from("buildings").select("name").eq("id", room.data.building_id).maybeSingle() : { data: null };

  return (
    <ConductForm
      inspection={{
        id: i.id,
        code: i.code,
        title: i.title,
        status: i.status,
        result: i.result,
        dueOn: i.due_on,
        repeats: i.repeats,
        completedOn: i.completed_at ? todayIso(ctx.timeZone, new Date(i.completed_at)) : null,
        instructions: i.instructions,
        remarks: i.remarks ?? "",
        checklist: readCheckpoints(i.checklist),
        answers: readAnswers(i.responses),
        startPhoto: i.start_photo,
        endPhoto: i.end_photo,
        assetName: asset.data?.name ?? null,
        assetCode: asset.data?.code ?? null,
        model: asset.data?.model ?? null,
        place: room.data ? placeText({ name: room.data.name, code: room.data.code, building: building.data?.name ?? "" }) : "",
        hasCorrectiveJob: Boolean(i.corrective_job_id),
      }}
      today={todayIso(ctx.timeZone)}
      backHref={back}
    />
  );
}
