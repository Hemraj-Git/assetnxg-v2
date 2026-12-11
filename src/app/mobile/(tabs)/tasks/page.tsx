import type { Metadata } from "next";
import { renderStamp } from "@/lib/render-stamp";
import { requireField } from "../../field-context";
import { TasksTab } from "./tasks-tab";

export const metadata: Metadata = { title: "Tasks" };

// Tasks, the technician's home (v1 field app, canvas "Tasks · Technician
// home"). The list is kept in the browser (TanStack Query, /api/q/mobile/tasks).
export default async function TasksPage() {
  const { ctx } = await requireField({ tab: "Tasks", next: "/mobile/tasks" });
  return <TasksTab orgId={ctx.brand.id} timeZone={ctx.timeZone} renderedAt={renderStamp()} />;
}
