import type { Metadata } from "next";
import { Inbox } from "lucide-react";
import { requireField } from "../../field-context";
import { ComingNext } from "../../coming-next";

export const metadata: Metadata = { title: "Requests" };

export default async function Page() {
  await requireField({ tab: "Requests", next: "/mobile/requests" });
  return (
    <ComingNext icon={Inbox} title="Requests">
      Your service requests appear here.
    </ComingNext>
  );
}
