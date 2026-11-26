'use client'

import React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Bell, PackageOpen, ScanLine, ShoppingCart, type LucideIcon } from 'lucide-react'
import { cn } from 'cn'
import { TAB_HREF, homeTab, tabForPath, type FieldRole } from '@/lib/field'
import { ROLE_ACCENT, navForRole } from './AppChrome'

// The field app on a desktop or laptop (owner, 26-11-2026): the same screens,
// with this menu on the left instead of the top bar and the bottom tabs.
// Shown from 1024 px wide; on a phone nothing changes.

type Item = { href: string; label: string; icon: LucideIcon; count?: number; countLabel?: string; active: boolean }

export function SideNav({
  role,
  orgName,
  unread,
  badges = {},
  purchases,
  store,
}: {
  role: FieldRole
  orgName: string
  unread: number
  /** Open work per tab (the same counts as the bottom bar). */
  badges?: Partial<Record<string, number>>
  /** With procurement on: how many wait for my approval. Null when off. */
  purchases: { waiting: number } | null
  store: boolean
}) {
  const path = usePathname()
  const tab = tabForPath(path) ?? (path === '/mobile' ? homeTab(role) : null)
  const { left, right } = navForRole(role)
  const under = (href: string) => path === href || path.startsWith(`${href}/`)

  const work: Item[] = [
    ...left.map((t) => ({ href: TAB_HREF[t.tab], label: t.label, icon: t.icon, count: badges[t.tab], countLabel: 'open', active: tab === t.tab })),
    { href: TAB_HREF.Scan, label: 'Scan QR code', icon: ScanLine, active: tab === 'Scan' },
    ...right
      .filter((t) => t.tab !== 'Profile')
      .map((t) => ({ href: TAB_HREF[t.tab], label: t.label, icon: t.icon, count: badges[t.tab], countLabel: 'open', active: tab === t.tab })),
  ]
  const more: Item[] = [
    ...(purchases
      ? [{ href: '/mobile/purchases', label: 'Purchase requests', icon: ShoppingCart, count: purchases.waiting, countLabel: 'waiting for you', active: under('/mobile/purchases') }]
      : []),
    ...(store ? [{ href: '/mobile/store', label: 'Store requests', icon: PackageOpen, active: under('/mobile/store') }] : []),
  ]
  const me: Item[] = [
    { href: '/mobile/notifications', label: 'Notifications', icon: Bell, count: unread, countLabel: 'unread', active: under('/mobile/notifications') },
    ...right.filter((t) => t.tab === 'Profile').map((t) => ({ href: TAB_HREF.Profile, label: t.label, icon: t.icon, active: tab === 'Profile' })),
  ]

  const link = (i: Item) => (
    <li key={i.href}>
      <Link
        href={i.href}
        aria-current={i.active ? 'page' : undefined}
        className={cn(
          'flex min-h-11 items-center gap-3 rounded-[10px] px-3 text-[15px] no-underline hover:bg-sunken focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary',
          i.active ? cn('bg-sunken font-semibold', ROLE_ACCENT[role].active) : 'font-medium text-text',
        )}
      >
        <i.icon className="h-5 w-5 shrink-0" strokeWidth={i.active ? 2.25 : 2} aria-hidden />
        <span className="min-w-0 flex-1 truncate">{i.label}</span>
        {i.count ? (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-text px-1.5 text-xs font-bold tabular-nums text-bg">
            {i.count > 99 ? '99+' : i.count}
            <span className="sr-only"> {i.countLabel}</span>
          </span>
        ) : null}
      </Link>
    </li>
  )

  return (
    <nav aria-label="Main" className="hidden h-dvh w-[248px] shrink-0 flex-col gap-5 overflow-y-auto border-r border-border bg-surface px-3 py-4 lg:flex">
      <div className="flex flex-col gap-1.5 px-3">
        <span className="text-[19px] font-bold text-text">Field Operations</span>
        <span className="flex min-w-0 items-center gap-2">
          <span className={cn('inline-flex h-6 shrink-0 items-center rounded-md px-2 text-[13px] font-semibold', ROLE_ACCENT[role].badge)}>{role}</span>
          <span className="truncate text-sm text-text-2">{orgName}</span>
        </span>
      </div>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">{work.map(link)}</ul>
      {more.length ? <ul className="m-0 flex list-none flex-col gap-0.5 border-t border-border p-0 pt-4">{more.map(link)}</ul> : null}
      <ul className="m-0 mt-auto flex list-none flex-col gap-0.5 border-t border-border p-0 pt-4">{me.map(link)}</ul>
    </nav>
  )
}
