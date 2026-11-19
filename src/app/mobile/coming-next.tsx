import type { LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/field";

/** A tab whose screen arrives in a later slice of Phase 4. */
export function ComingNext({ icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <div className="p-4">
      <EmptyState icon={icon} title={title}>
        {children}
      </EmptyState>
    </div>
  );
}
