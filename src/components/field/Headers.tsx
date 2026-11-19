import React from 'react'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'

// An inner screen's header (v1 field kit): Back, a small line above (an ID or
// the app name) and the screen's title. Back is a link to the parent screen,
// so it works after a reload too (07 lesson 10).
export function ScreenHeader({ title, kicker, backHref, backLabel = 'Back', aside }: { title: string; kicker?: string; backHref: string; backLabel?: string; aside?: React.ReactNode }) {
  return (
    <header className="shrink-0 border-b border-border bg-surface pt-[env(safe-area-inset-top)] pr-3 pl-1">
      <div className="flex min-h-[60px] items-center gap-1">
        <Link href={backHref} aria-label={backLabel} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-text hover:bg-sunken">
          <ArrowLeft className="h-6 w-6" strokeWidth={2} aria-hidden />
        </Link>
        <div className="flex min-w-0 flex-1 flex-col gap-px">
          {kicker ? <span className="font-mono text-[13px] font-medium text-text-2">{kicker}</span> : null}
          <h1 className="m-0 truncate text-lg font-bold text-text">{title}</h1>
        </div>
        {aside}
      </div>
    </header>
  )
}
