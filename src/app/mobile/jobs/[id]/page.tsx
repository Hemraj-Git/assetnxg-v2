import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchX } from "lucide-react";
import { ButtonLink, EmptyState, ScreenHeader } from "@/components/field";
import { todayIso } from "@/lib/dates";
import { TAB_HREF } from "@/lib/field";
import { isId } from "@/lib/form-actions";
import { storedItems } from "@/lib/templates";
import { requireField } from "../../field-context";
import { FieldSkeleton } from "../../field-skeleton";
import { placeText } from "../data";
import { JobForm, type JobData } from "./job-form";

export const metadata: Metadata = { title: "Job" };

// One job on the phone (v1 field app, WorkOrderScreen / CleaningTaskScreen):
// preventive, breakdown or cleaning, worked through step by step. A finished
// job opens read-only. Its own address, so a reload or a link lands here.
export default function JobPage({ params }: PageProps<"/mobile/jobs/[id]">) {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <Job params={params} />
    </Suspense>
  );
}

async function Job({ params }: Pick<PageProps<"/mobile/jobs/[id]">, "params">) {
  const { id } = await params;
  const { ctx, supabase, role } = await requireField({ next: `/mobile/jobs/${id}` });
  const org = ctx.brand.id;
  const back = role === "Housekeeping" ? TAB_HREF.Cleaning : TAB_HREF.Tasks;
  const { data: w } = isId(id)
    ? await supabase
        .from("work_orders")
        .select(
          "id, code, kind, title, status, priority, due_on, repeats, completed_at, source, issue_logged, instructions, checklist, checklist_responses, diagnosis, solution, technician_remarks, parts_used, done_by, vendor_id, vendor_ticket_no, vendor_tech_name, vendor_tech_phone, vendor_service_on, vendor_remarks, vendor_cost, start_photo, completion_photo, vendor_job_sheet, asset_id, room_id, assigned_to",
        )
        .eq("organization_id", org)
        .eq("id", id)
        .maybeSingle()
    : { data: null };

  if (!w || w.assigned_to !== ctx.user.id) {
    return (
      <>
        <ScreenHeader title="Job" backHref={back} />
        <main className="flex-1 overflow-y-auto p-4">
          <EmptyState icon={SearchX} title="Job not found" action={<ButtonLink href={back} block={false}>Back to your list</ButtonLink>}>
            It may have been reassigned or removed.
          </EmptyState>
        </main>
      </>
    );
  }

  const [asset, request, vendors, repairs] = await Promise.all([
    w.asset_id ? supabase.from("assets").select("name, code, model, room_id, last_serviced_on").eq("id", w.asset_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase
      .from("service_requests")
      .select("code, title, description, requester_name, requester_role, created_at, due_at, photo_paths")
      .eq("organization_id", org)
      .eq("work_order_id", w.id)
      .maybeSingle(),
    w.kind === "corrective" ? supabase.from("vendors").select("id, name, phone").eq("organization_id", org) : Promise.resolve({ data: [] }),
    w.kind === "housekeeping"
      ? Promise.resolve({ data: [] })
      : supabase
          .from("outside_repairs")
          .select("id, code, scope, component_name, fault, sent_by, vendor_id, sent_on, expected_back_on, estimated_cost, status, returned_on, outcome, actual_cost, return_remarks")
          .eq("organization_id", org)
          .eq("work_order_id", w.id)
          .order("sent_on"),
  ]);
  const roomId = w.room_id ?? asset.data?.room_id ?? null;
  const room = roomId ? await supabase.from("rooms").select("name, code, floor, building_id").eq("id", roomId).maybeSingle() : { data: null };
  const building = room.data ? await supabase.from("buildings").select("name").eq("id", room.data.building_id).maybeSingle() : { data: null };
  const vendorList = (vendors.data ?? []).sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  const vendorName = new Map(vendorList.map((v) => [v.id, v.name]));

  const job: JobData = {
    id: w.id,
    code: w.code,
    kind: w.kind,
    title: w.title,
    status: w.status,
    priority: w.priority,
    dueOn: w.due_on,
    repeats: w.repeats,
    completedOn: w.completed_at ? todayIso(ctx.timeZone, new Date(w.completed_at)) : null,
    fromRequest: w.source === "service_request",
    issueLogged: w.issue_logged,
    instructions: w.instructions,
    checklist: storedItems(w.checklist),
    responses: (w.checklist_responses ?? {}) as JobData["responses"],
    diagnosis: w.diagnosis ?? "",
    solution: w.solution ?? "",
    remarks: w.technician_remarks ?? "",
    parts: Array.isArray(w.parts_used) ? (w.parts_used as JobData["parts"]) : [],
    doneBy: w.done_by,
    vendorId: w.vendor_id ?? "",
    vendorTicketNo: w.vendor_ticket_no ?? "",
    vendorTechName: w.vendor_tech_name ?? "",
    vendorTechPhone: w.vendor_tech_phone ?? "",
    vendorServiceOn: w.vendor_service_on,
    vendorRemarks: w.vendor_remarks ?? "",
    vendorCost: w.vendor_cost,
    startPhoto: w.start_photo,
    completionPhoto: w.completion_photo,
    jobSheet: w.vendor_job_sheet,
    asset: asset.data ? { name: asset.data.name, code: asset.data.code, model: asset.data.model, lastServicedOn: asset.data.last_serviced_on } : null,
    room: room.data ? { name: room.data.name, code: room.data.code, floor: room.data.floor, building: building.data?.name ?? "" } : null,
    place: room.data ? placeText({ name: room.data.name, code: room.data.code, building: building.data?.name ?? "" }) : "",
    request: request.data
      ? {
          code: request.data.code,
          text: [request.data.title, request.data.description].filter(Boolean).join("\n"),
          who: request.data.requester_name,
          createdAt: request.data.created_at,
          dueAt: request.data.due_at,
          photos: request.data.photo_paths ?? [],
        }
      : null,
    repairs: (repairs.data ?? []).map((r) => ({
      id: r.id,
      code: r.code,
      what: r.scope === "component" && r.component_name ? r.component_name : (asset.data?.name ?? "The asset"),
      fault: r.fault,
      sentBy: r.sent_by,
      vendor: vendorName.get(r.vendor_id) ?? "the vendor",
      sentOn: r.sent_on,
      expectedBackOn: r.expected_back_on,
      estimate: r.estimated_cost,
      status: r.status,
      returnedOn: r.returned_on,
      outcome: r.outcome,
      actual: r.actual_cost,
      remarks: r.return_remarks,
    })),
  };

  return <JobForm job={job} vendors={vendorList} today={todayIso(ctx.timeZone)} timeZone={ctx.timeZone} backHref={back} canAddVendor={role === "Technician"} />;
}
