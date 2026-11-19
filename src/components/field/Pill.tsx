import React from 'react'
import {
  ArrowDown, ArrowUp, Calendar, Circle, CircleCheck, CircleDot, CircleX, Clock, Equal, Package, Phone, Play, ShieldCheck,
  TriangleAlert, Truck, User, Wrench, type LucideIcon,
} from 'lucide-react'
import { cn } from 'cn'

// Status pills (redesign canvas, Components -> pills). The rule of the design:
// colour never travels alone -- every pill is colour + icon + word, so it reads
// for colour-blind people and in direct sunlight.

export type PillTone = 'danger' | 'warning' | 'info' | 'neutral' | 'muted' | 'success' | 'outline' | 'outlineDanger' | 'outlinePrimary'

const TONES: Record<PillTone, string> = {
  danger: 'border-danger-tint bg-danger-tint text-danger',
  warning: 'border-warning-tint bg-warning-tint text-warning',
  info: 'border-info-tint bg-info-tint text-primary',
  neutral: 'border-sunken bg-sunken text-text-2',
  muted: 'border-sunken bg-sunken text-text-3',
  success: 'border-success-tint bg-success-tint text-success',
  outline: 'border-border-strong bg-surface text-text-2',
  outlineDanger: 'border-danger bg-surface text-danger',
  outlinePrimary: 'border-primary bg-surface text-primary',
}

export function Pill({ tone, icon: Icon, children, className }: { tone: PillTone; icon: LucideIcon; children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-7 items-center gap-[5px] whitespace-nowrap rounded-full border-[1.5px] px-2.5 text-sm font-semibold leading-none',
        TONES[tone],
        className,
      )}
    >
      <Icon className="h-[15px] w-[15px] shrink-0" strokeWidth={2.25} aria-hidden />
      {children}
    </span>
  )
}

// A plain fact about a job, not a status: "With vendor", "Sent for outside repair".
export function Tag({ icon: Icon, children, className }: { icon: LucideIcon; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex h-7 items-center gap-[5px] whitespace-nowrap rounded-md bg-sunken px-[9px] text-sm font-medium text-text', className)}>
      <Icon className="h-[15px] w-[15px] shrink-0" strokeWidth={2} aria-hidden />
      {children}
    </span>
  )
}

export const WithVendorTag = () => <Tag icon={Truck}>With vendor</Tag>
export const OutsideRepairTag = () => <Tag icon={Package}>Sent for outside repair</Tag>

type Spec = { tone: PillTone; icon: LucideIcon; label: string }

// Each mapping takes the value as the app stores it and returns how it looks.
// Unknown values get a neutral pill with the value itself, never a crash.
const fallback = (value: string): Spec => ({ tone: 'neutral', icon: Circle, label: value || '—' })

export const PRIORITY: Record<string, Spec> = {
  critical: { tone: "danger", icon: TriangleAlert, label: "Critical" },
  high: { tone: "warning", icon: ArrowUp, label: "High" },
  medium: { tone: "info", icon: Equal, label: "Medium" },
  low: { tone: "neutral", icon: ArrowDown, label: "Low" },
}

// v2 statuses as the database stores them; "overdue" is worked out on screen.
export const WORK_STATUS: Record<string, Spec> = {
  scheduled: { tone: "outline", icon: Calendar, label: "Scheduled" },
  in_progress: { tone: "info", icon: Play, label: "In progress" },
  completed: { tone: "success", icon: CircleCheck, label: "Completed" },
  cancelled: { tone: "muted", icon: CircleX, label: "Cancelled" },
  overdue: { tone: "outlineDanger", icon: Clock, label: "Overdue" },
}

// No Escalated in v2 (owner, 18-11-2026).
export const REQUEST_STATUS: Record<string, Spec> = {
  open: { tone: "outlinePrimary", icon: CircleDot, label: "Open" },
  in_progress: { tone: "info", icon: Play, label: "In progress" },
  resolved: { tone: "success", icon: CircleCheck, label: "Resolved" },
  closed: { tone: "neutral", icon: CircleCheck, label: "Closed" },
}

export const RESULT: Record<string, Spec> = {
  pass: { tone: "success", icon: CircleCheck, label: "PASS" },
  fail: { tone: "danger", icon: CircleX, label: "FAIL" },
  not_applicable: { tone: "muted", icon: Circle, label: "Not applicable" },
}

export const ROOM_STATE: Record<string, Spec> = {
  available: { tone: "success", icon: CircleCheck, label: "Available" },
  occupied: { tone: "warning", icon: User, label: "Occupied" },
  under_maintenance: { tone: "warning", icon: Wrench, label: "Under maintenance" },
}

export const CONTRACT: Record<string, Spec> = {
  amc: { tone: 'success', icon: ShieldCheck, label: 'AMC active' },
  onDemand: { tone: 'neutral', icon: Phone, label: 'On-demand' },
}

export function specFor(table: Record<string, Spec>, value: string | undefined | null): Spec {
  return (value && table[value]) || fallback(value ?? '')
}

const from = (table: Record<string, Spec>) =>
  function MappedPill({ value, className }: { value: string | undefined | null; className?: string }) {
    const s = specFor(table, value)
    return (
      <Pill tone={s.tone} icon={s.icon} className={className}>
        {s.label}
      </Pill>
    )
  }

export const PriorityPill = from(PRIORITY)
export const WorkStatusPill = from(WORK_STATUS)
export const RequestStatusPill = from(REQUEST_STATUS)
export const ResultPill = from(RESULT)
export const RoomPill = from(ROOM_STATE)
export const ContractPill = from(CONTRACT)
