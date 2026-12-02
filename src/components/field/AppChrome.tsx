'use client'

import React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Bell, CircleAlert, ClipboardCheck, House, Info, X, DoorOpen, Inbox, RefreshCw, ScanLine, Sparkles, UserRound, WifiOff, Wrench, CircleCheck, type LucideIcon,
} from 'lucide-react'
import { cn } from 'cn'
import { TAB_HREF, homeTab, tabForPath, tabsForRole, type FieldRole, type FieldTab } from '@/lib/field'

export type { FieldRole, FieldTab }
export { TAB_HREF, homeTab, tabForPath }

/** The tabs of a role, with label and icon. */
export function navForRole(role: FieldRole): { left: TabDef[]; right: TabDef[] } {
  const { left, right } = tabsForRole(role)
  const def = (t: FieldTab) => TAB[t as Exclude<FieldTab, 'Scan'>]
  return { left: left.map(def), right: right.map(def) }
}

// The frame around every field-app screen: the top bar, the banners under it,
// and the bottom navigation (redesign canvas, "Navigation per role").


// Each role's accent: its badge in the top bar and its active tab.
export const ROLE_ACCENT: Record<FieldRole, { badge: string; active: string }> = {
  Technician: { badge: 'bg-primary-weak text-primary', active: 'text-primary' },
  Housekeeping: { badge: 'bg-housekeeping-tint text-housekeeping', active: 'text-housekeeping' },
  Faculty: { badge: 'bg-inspection-tint text-inspection', active: 'text-inspection' },
  Guest: { badge: 'bg-guest-tint text-guest', active: 'text-guest' },
}

export function AppBar({
  role,
  unread = 0,
  bellHref = '/mobile/notifications',
  title = 'Field Operations',
}: {
  role: FieldRole
  unread?: number
  bellHref?: string
  title?: string
}) {
  return (
    <header className="shrink-0 border-b border-border bg-surface pl-4 pr-2 pt-[env(safe-area-inset-top)]">
      <div className="flex h-14 items-center gap-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="truncate text-[19px] font-bold text-text max-[359px]:text-[17px]">{title}</span>
          <span className={cn('inline-flex h-6 shrink-0 items-center rounded-md px-2 text-[13px] font-semibold', ROLE_ACCENT[role].badge)}>{role}</span>
        </div>
        <Link
          href={bellHref}
          aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
          className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-text hover:bg-sunken focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Bell className="h-6 w-6" strokeWidth={2} aria-hidden />
          {unread ? (
            <span className="absolute right-[3px] top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-surface bg-danger px-[5px] text-xs font-bold tabular-nums text-white">
              {unread > 99 ? '99+' : unread}
            </span>
          ) : null}
        </Link>
      </div>
    </header>
  )
}

// Shown on every screen while the person is checked into a room.
export function ActiveRoomBanner({ room, onCheckOut, busy }: { room: string; onCheckOut: () => void; busy?: boolean }) {
  return (
    <div className="flex shrink-0 items-center gap-2.5 bg-primary-pressed py-1 pl-4 pr-2 text-white">
      <DoorOpen className="h-5 w-5 shrink-0" strokeWidth={2} aria-hidden />
      <div className="min-w-0 flex-1 text-[15px] leading-tight">
        <span className="opacity-85">Active in:</span> <strong className="font-semibold">{room}</strong>
      </div>
      <button
        type="button"
        onClick={onCheckOut}
        disabled={busy}
        className="min-h-11 rounded-[10px] border-[1.5px] border-white/70 px-3.5 text-[15px] font-semibold text-white hover:bg-white/10 disabled:opacity-60"
      >
        Check out
      </button>
    </div>
  )
}

// No connection. Nothing is queued on the phone (an honest message, not the
// design's "will sync": saving while offline is not built), so it says that
// changes cannot be saved until the connection is back.
export function OfflineBanner({ onRetry }: { onRetry?: () => void }) {
  return (
    <div role="status" className="flex shrink-0 items-center gap-2.5 border-b border-warning/40 bg-warning-tint py-1.5 pl-4 pr-2 text-warning-ink">
      <WifiOff className="h-5 w-5 shrink-0" strokeWidth={2} aria-hidden />
      <div className="min-w-0 flex-1 text-[15px] leading-tight">
        <strong className="font-semibold">No connection.</strong> You can look around, but nothing can be saved until you are back online.
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="flex min-h-11 items-center gap-1.5 rounded-[10px] border-[1.5px] border-warning bg-surface px-3 text-[15px] font-semibold text-warning-ink"
        >
          <RefreshCw className="h-4 w-4" strokeWidth={2} aria-hidden />
          Retry
        </button>
      ) : null}
    </div>
  )
}

// A short confirmation that floats above the bottom bar, with an optional action.
// `tone`: what happened. An error is read out at once (role="alert").
export function Toast({
  children,
  action,
  onAction,
  tone = 'success',
  onDismiss,
}: {
  children: React.ReactNode
  action?: string
  onAction?: () => void
  tone?: 'success' | 'error' | 'info'
  onDismiss?: () => void
}) {
  const Icon = tone === 'error' ? CircleAlert : tone === 'info' ? Info : CircleCheck
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className="flex items-center gap-3 rounded-[14px] bg-[#0F172A] py-3 pl-3.5 pr-2.5 text-white shadow-field-toast">
      <Icon
        className={cn('h-[22px] w-[22px] shrink-0', tone === 'error' ? 'text-[#F87171]' : tone === 'info' ? 'text-[#93C5FD]' : 'text-[#4ADE80]')}
        strokeWidth={2.25}
        aria-hidden
      />
      <div className="flex-1 text-base font-medium leading-snug">{children}</div>
      {action && onAction ? (
        <button type="button" onClick={onAction} className="min-h-11 px-2 text-base font-semibold text-[#93C5FD]">
          {action}
        </button>
      ) : null}
      {onDismiss ? (
        <button type="button" onClick={onDismiss} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-white/80 hover:bg-white/10">
          <X className="h-5 w-5" strokeWidth={2} aria-hidden />
        </button>
      ) : null}
    </div>
  )
}

// ---- Bottom navigation ----


interface TabDef {
  tab: FieldTab
  label: string
  icon: LucideIcon
}

const TAB: Record<Exclude<FieldTab, 'Scan'>, TabDef> = {
  Home: { tab: 'Home', label: 'Home', icon: House },
  Tasks: { tab: 'Tasks', label: 'Tasks', icon: Wrench },
  Cleaning: { tab: 'Cleaning', label: 'Cleaning', icon: Sparkles },
  Inspections: { tab: 'Inspections', label: 'Inspections', icon: ClipboardCheck },
  Requests: { tab: 'Requests', label: 'Requests', icon: Inbox },
  Profile: { tab: 'Profile', label: 'Profile', icon: UserRound },
}

export function BottomNav({
  role,
  badges = {},
}: {
  role: FieldRole
  // Counts of OPEN work per tab (notifications live on the bell, not here).
  badges?: Partial<Record<FieldTab, number>>
}) {
  const { left, right } = navForRole(role)
  const accent = ROLE_ACCENT[role].active
  const active = tabForPath(usePathname()) ?? homeTab(role)

  const item = (t: TabDef) => {
    const on = t.tab === active
    const count = badges[t.tab]
    return (
      <Link
        key={t.tab}
        href={TAB_HREF[t.tab]}
        aria-current={on ? 'page' : undefined}
        className={cn(
          'relative flex min-h-[60px] no-underline min-w-0 flex-1 basis-0 flex-col items-center justify-center gap-[3px] pt-1.5 text-[13px] max-[389px]:text-[12px]',
          on ? cn('font-bold', accent) : 'font-medium text-text-2',
        )}
      >
        <span className="relative flex">
          <t.icon className="h-6 w-6" strokeWidth={on ? 2.25 : 2} aria-hidden />
          {count ? (
            <span className="absolute -top-1.5 left-3.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-surface bg-text px-[5px] text-xs font-bold tabular-nums text-bg">
              {count > 99 ? '99+' : count}
              <span className="sr-only"> open</span>
            </span>
          ) : null}
        </span>
        <span className="max-w-full truncate">{t.label}</span>
      </Link>
    )
  }

  // Measured in IBM Plex Sans: "Inspections" is 71 px (73 px bold) at 13 px. Below
  // 390 px wide the labels drop to 12 px and the Scan column to 76 px, so it still
  // fits on 360 and 375 px phones; narrower than that, a label ends in an ellipsis.
  const scanOn = active === 'Scan'
  return (
    <nav aria-label="Main" className="flex shrink-0 items-stretch border-t border-border bg-surface px-1 pb-[max(8px,env(safe-area-inset-bottom))] shadow-field-bar">
      <div className="flex min-w-0 flex-1 basis-0">{left.map(item)}</div>
      <div className="flex w-[84px] shrink-0 flex-col items-center gap-0.5 max-[389px]:w-[76px]">
        <Link
          href={TAB_HREF.Scan}
          aria-label="Scan QR code"
          aria-current={scanOn ? 'page' : undefined}
          className="-mt-[22px] flex h-16 w-16 items-center justify-center rounded-full border-4 border-surface bg-primary-pressed text-white shadow-field-scan transition active:scale-95"
        >
          <ScanLine className="h-7 w-7" strokeWidth={2.25} aria-hidden />
        </Link>
        <span className={cn('text-[13px] font-bold', scanOn ? 'text-primary-pressed' : 'text-primary')}>Scan</span>
      </div>
      <div className="flex min-w-0 flex-1 basis-0">{right.map(item)}</div>
    </nav>
  )
}
