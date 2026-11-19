import { CircleCheck, CircleX, FileText, Hourglass, ShoppingCart, Undo2, Wallet, type LucideIcon } from "lucide-react";
import { StatusChip } from "@/components/ui/status-chip";
import { REQUISITION_STATUS_LABEL, REQUISITION_STATUS_TONE, type RequisitionStatus } from "@/lib/procurement";

const ICON: Record<RequisitionStatus, LucideIcon> = {
  draft: FileText,
  submitted: Hourglass,
  returned: Undo2,
  need_approved: ShoppingCart,
  spend_pending: Wallet,
  approved: CircleCheck,
  rejected: CircleX,
  cancelled: CircleX,
};

export function RequisitionChip({ status, className }: { status: RequisitionStatus; className?: string }) {
  return (
    <StatusChip tone={REQUISITION_STATUS_TONE[status]} icon={ICON[status]} className={className}>
      {REQUISITION_STATUS_LABEL[status]}
    </StatusChip>
  );
}
