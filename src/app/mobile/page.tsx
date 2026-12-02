import { redirect } from "next/navigation";
import { homeTab, TAB_HREF } from "@/lib/field";
import { startWorkspace } from "@/lib/workspace-server";
import { requireField } from "./field-context";

// /mobile opens the role's home tab (Home, Tasks, Cleaning, or Scan for a
// guest), or Desktop for someone who chose that on this device.
export default async function FieldHome() {
  const { ctx, role } = await requireField();
  if ((await startWorkspace(ctx)) === "desktop") redirect("/admin");
  redirect(TAB_HREF[homeTab(role)]);
}
