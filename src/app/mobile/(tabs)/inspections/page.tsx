import type { Metadata } from "next";
import { ClipboardCheck } from "lucide-react";
import { requireField } from "../../field-context";
import { ComingNext } from "../../coming-next";

export const metadata: Metadata = { title: "Inspections" };

export default async function Page() {
  await requireField({ tab: "Inspections", next: "/mobile/inspections" });
  return (
    <ComingNext icon={ClipboardCheck} title="Inspections">
      Inspections assigned to you appear here.
    </ComingNext>
  );
}
