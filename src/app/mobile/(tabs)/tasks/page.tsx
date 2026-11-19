import type { Metadata } from "next";
import { Wrench } from "lucide-react";
import { requireField } from "../../field-context";
import { ComingNext } from "../../coming-next";

export const metadata: Metadata = { title: "Tasks" };

export default async function Page() {
  await requireField({ tab: "Tasks", next: "/mobile/tasks" });
  return (
    <ComingNext icon={Wrench} title="Tasks">
      Your preventive and breakdown jobs appear here.
    </ComingNext>
  );
}
