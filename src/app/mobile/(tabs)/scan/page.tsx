import type { Metadata } from "next";
import { ScanLine } from "lucide-react";
import { requireField } from "../../field-context";
import { ComingNext } from "../../coming-next";

export const metadata: Metadata = { title: "Scan" };

export default async function Page() {
  await requireField({ tab: "Scan", next: "/mobile/scan" });
  return (
    <ComingNext icon={ScanLine} title="Scan">
      Scan a room or asset label to check in or report a problem.
    </ComingNext>
  );
}
