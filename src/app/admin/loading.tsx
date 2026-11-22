import { PageSkeleton } from "@/components/shell/page-skeleton";

// Shown at once on every move between desk pages while the new page loads.
export default function Loading() {
  return <PageSkeleton />;
}
