import { ListSkeleton } from "@/components/field";

export function FieldSkeleton() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="h-14 shrink-0 border-b border-border bg-surface" />
      <div className="p-4">
        <ListSkeleton count={3} label="Loading your work" />
      </div>
    </div>
  );
}
