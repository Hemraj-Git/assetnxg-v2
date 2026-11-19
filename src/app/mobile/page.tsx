import { redirect } from "next/navigation";
import { homeTab, TAB_HREF } from "@/lib/field";
import { requireField } from "./field-context";

// /mobile opens the role's home tab (01: Tasks, Cleaning, Inspections, or Scan for a guest).
export default async function FieldHome() {
  const { role } = await requireField();
  redirect(TAB_HREF[homeTab(role)]);
}
