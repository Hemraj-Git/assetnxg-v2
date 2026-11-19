import type { RequestStatus } from "@/lib/service-requests";

// Requests in the field app (v1 fieldRequests): what stops a submit, and a
// request's progress as the requester sees it. Pure.

export type NewRequestField = "roomId" | "assetId" | "description" | "photos";

/** What stops a submit (v1): the room; for maintenance in a room with
 *  equipment, which equipment; what is wrong; photos still uploading. */
export function newRequestProblems(d: {
  kind: "maintenance" | "housekeeping";
  roomId: string;
  roomHasEquipment: boolean;
  assetId: string;
  description: string;
  uploading: number;
  failed: number;
}): { field: NewRequestField; message: string }[] {
  const out: { field: NewRequestField; message: string }[] = [];
  if (!d.roomId) out.push({ field: "roomId", message: "Choose the room." });
  if (d.kind === "maintenance" && d.roomId && d.roomHasEquipment && !d.assetId) out.push({ field: "assetId", message: "Choose the equipment that needs attention, or “Something else in the room”." });
  if (!d.description.trim()) out.push({ field: "description", message: "Describe the problem." });
  if (d.uploading) out.push({ field: "photos", message: "Wait for the photos to finish uploading." });
  if (d.failed) out.push({ field: "photos", message: "A photo didn't upload. Retry it or take it again." });
  return out;
}

/** "Not about one piece of equipment": chosen on purpose, not left blank. */
export const WHOLE_ROOM = "room";

export type Step = { title: string; state: "done" | "current" | "upcoming"; detail?: string };

/** Raised → Handed to the team → Being worked on → Resolved / Closed (02;
 *  no Escalated in v2). */
export function requestSteps(r: { status: RequestStatus; hasJob: boolean; jobCode: string | null; closeReason: string | null }): Step[] {
  const handed = r.hasJob || r.status !== "open";
  const working = r.status === "in_progress" || r.status === "resolved";
  const finished = r.status === "resolved" || r.status === "closed";
  const steps: Step[] = [
    { title: "Raised", state: "done" },
    { title: "Handed to the team", state: handed ? "done" : finished ? "done" : "current", detail: r.jobCode ? `Job ${r.jobCode}` : undefined },
  ];
  if (r.status !== "closed" || working) steps.push({ title: "Being worked on", state: finished ? "done" : working ? "current" : "upcoming" });
  steps.push(
    r.status === "closed"
      ? { title: "Closed", state: "done", detail: r.closeReason ?? undefined }
      : { title: "Resolved", state: r.status === "resolved" ? "done" : "upcoming" },
  );
  if (!handed && !finished) steps[1].state = "current";
  return steps;
}
