import type { Metadata } from "next";
import { Sparkles } from "lucide-react";
import { requireField } from "../../field-context";
import { ComingNext } from "../../coming-next";

export const metadata: Metadata = { title: "Cleaning" };

export default async function Page() {
  await requireField({ tab: "Cleaning", next: "/mobile/cleaning" });
  return (
    <ComingNext icon={Sparkles} title="Cleaning">
      Your cleaning jobs appear here.
    </ComingNext>
  );
}
