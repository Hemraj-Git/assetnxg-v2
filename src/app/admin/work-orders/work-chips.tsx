import { Ban, CircleCheck, CircleDot, Clock, Flame, SignalHigh, SignalLow, SignalMedium } from "lucide-react";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import { PRIORITY_LABEL, type SlaPriority } from "@/lib/categories";
import { WORK_STATUS_LABEL, type WorkStatus } from "@/lib/work-orders";

const STATUS_LOOK: Record<WorkStatus, { tone: ChipTone; icon: typeof Clock }> = {
  scheduled: { tone: "info", icon: Clock },
  in_progress: { tone: "warning", icon: CircleDot },
  completed: { tone: "success", icon: CircleCheck },
  cancelled: { tone: "neutral", icon: Ban },
};

export function WorkStatusChip({ status, className }: { status: WorkStatus; className?: string }) {
  return (
    <StatusChip tone={STATUS_LOOK[status].tone} icon={STATUS_LOOK[status].icon} className={className}>
      {WORK_STATUS_LABEL[status]}
    </StatusChip>
  );
}

const PRIORITY_LOOK: Record<SlaPriority, { tone: ChipTone; icon: typeof Flame }> = {
  critical: { tone: "danger", icon: Flame },
  high: { tone: "warning", icon: SignalHigh },
  medium: { tone: "neutral", icon: SignalMedium },
  low: { tone: "neutral", icon: SignalLow },
};

export function PriorityChip({ priority }: { priority: SlaPriority }) {
  return (
    <StatusChip tone={PRIORITY_LOOK[priority].tone} icon={PRIORITY_LOOK[priority].icon}>
      {PRIORITY_LABEL[priority]}
    </StatusChip>
  );
}
