import { Box, CircleCheck, CircleX, FileText, Hourglass, ListChecks, PackageCheck, ShoppingCart, Truck, Undo2, Wallet, Wrench, Zap, type LucideIcon } from "lucide-react";
import { StatusChip } from "@/components/ui/status-chip";
import { REQUEST_KIND_LABEL, REQUISITION_STATUS_LABEL, REQUISITION_STATUS_TONE, urgentClock, type RequestKind, type RequisitionStatus } from "@/lib/procurement";

const ICON: Record<RequisitionStatus, LucideIcon> = {
  draft: FileText,
  submitted: Hourglass,
  returned: Undo2,
  need_approved: ShoppingCart,
  selection_pending: ListChecks,
  spend_pending: Wallet,
  approved: CircleCheck,
  ordered: Truck,
  completed: PackageCheck,
  rejected: CircleX,
  cancelled: CircleX,
};

/** Goods or a service. */
export function KindChip({ kind }: { kind: RequestKind }) {
  return (
    <StatusChip tone="neutral" icon={kind === "service" ? Wrench : Box}>
      {REQUEST_KIND_LABEL[kind]}
    </StatusChip>
  );
}

/** "Urgent", or "Past 48 hours" once an urgent request is over its aim. */
export function UrgentChip({ submittedAt, closedAt, now }: { submittedAt: string | null; closedAt: string | null; now: string }) {
  const late = submittedAt && !closedAt ? urgentClock(submittedAt, closedAt, new Date(now)).late : false;
  return (
    <StatusChip tone="danger" icon={Zap}>
      {late ? "Past 48 hours" : "Urgent"}
    </StatusChip>
  );
}

export function RequisitionChip({ status, className }: { status: RequisitionStatus; className?: string }) {
  return (
    <StatusChip tone={REQUISITION_STATUS_TONE[status]} icon={ICON[status]} className={className}>
      {REQUISITION_STATUS_LABEL[status]}
    </StatusChip>
  );
}
