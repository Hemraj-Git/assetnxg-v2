'use client'

import React, { useRef } from 'react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import type { LucideIcon } from 'lucide-react'
import { cn } from 'cn'
import { Button } from './Button'

// A panel that slides up from the bottom of the phone (v1 field kit, redesign
// canvas "Bottom sheet"), on Radix Dialog: Escape, focus trapping and "nothing
// behind it scrolls" come with it. On a desktop (1024 px and up) it opens as a
// dialog in the middle of the screen instead.

export function BottomSheet({
  title,
  onClose,
  children,
  className,
  preventClose,
  initialFocusRef,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
  className?: string
  /** While saving: no closing by Escape or a tap outside. */
  preventClose?: boolean
  initialFocusRef?: React.RefObject<HTMLElement | null>
}) {
  return (
    <DialogPrimitive.Root open onOpenChange={o => !o && !preventClose && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-scrim data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={e => {
            if (initialFocusRef?.current) {
              e.preventDefault()
              initialFocusRef.current.focus()
            }
          }}
          className={cn(
            'fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full max-w-[480px] flex-col gap-4 overflow-y-auto rounded-t-[22px] bg-surface px-4 pt-2.5 font-sans text-text shadow-field-sheet [&>*]:shrink-0',
            'pb-[max(20px,env(safe-area-inset-bottom))] data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom',
            'lg:inset-x-auto lg:bottom-auto lg:left-1/2 lg:top-1/2 lg:max-h-[85dvh] lg:max-w-[520px] lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-[22px] lg:p-6 lg:data-[state=open]:slide-in-from-bottom-0 lg:data-[state=open]:zoom-in-95',
            className,
          )}
        >
          <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
          <span className="h-[5px] w-10 shrink-0 self-center rounded-full bg-border-strong lg:hidden" aria-hidden />
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

// "Are you sure?" for things that can't be undone: Complete & close, Check
// out, Sign out. The safe choice (Cancel) has the focus, so Enter doesn't
// confirm by accident.
export function ConfirmSheet({
  title,
  body,
  icon: Icon,
  tone = 'primary',
  confirmLabel,
  onConfirm,
  onCancel,
  busy,
}: {
  title: string
  body: React.ReactNode
  icon: LucideIcon
  tone?: 'primary' | 'destructive'
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
  busy?: boolean
}) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  return (
    <BottomSheet title={title} onClose={onCancel} preventClose={busy} initialFocusRef={cancelRef}>
      <span className={cn('flex h-14 w-14 items-center justify-center rounded-full', tone === 'destructive' ? 'bg-danger-tint' : 'bg-primary-weak')}>
        <Icon className={cn('h-7 w-7', tone === 'destructive' ? 'text-danger' : 'text-primary')} strokeWidth={2} aria-hidden />
      </span>
      <h2 className="m-0 text-[22px] leading-tight font-bold" aria-hidden>
        {title}
      </h2>
      <div className="m-0 text-[17px] leading-relaxed text-text-2">{body}</div>
      <div className="flex flex-col gap-2.5">
        <Button variant={tone === 'destructive' ? 'destructive' : 'primary'} icon={Icon} loading={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button ref={cancelRef} variant="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </BottomSheet>
  )
}
