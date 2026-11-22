"use client";

import { useState } from "react";
import { Check, CircleCheck, Copy, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { accountDetailsText, type AccountDetails } from "@/lib/temp-password";

/**
 * Shown once, right after an account is made or given a new temporary
 * password (owner, 22-11-2026): who it is for, where to sign in, and the
 * temporary password with Copy buttons. A click outside doesn't close it, so
 * the password isn't lost by accident.
 */
export function AccountDetailsDialog({ account, onClose }: { account: AccountDetails; onClose: () => void }) {
  const facts: { label: string; value: string }[] = [
    { label: "Name", value: account.name ?? "" },
    { label: "Email (to sign in)", value: account.email },
    { label: "Mobile", value: account.phone ?? "" },
    { label: "Roles", value: account.roles ?? "" },
    { label: "Department", value: account.department ?? "" },
    { label: "Organisation", value: account.orgName },
    { label: "Sign in at", value: account.signInUrl },
    { label: "Works until", value: account.validUntil },
  ].filter((f) => f.value);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="md" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="text-card-title">{account.kind === "created" ? "Account created" : "New temporary password"}</DialogTitle>
          <DialogDescription>
            {account.name ?? account.email} signs in with this temporary password and chooses their own the first time.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          {account.emailed ? (
            <p role="status" className="flex items-start gap-2 rounded-sm bg-success-tint px-3 py-2.5 text-small text-success-ink">
              <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>These details were emailed to {account.email}.</span>
            </p>
          ) : (
            <p role="alert" className="flex items-start gap-2 rounded-sm bg-warning-tint px-3 py-2.5 text-small text-warning-ink">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>The email couldn&apos;t be sent. Share these details with them privately (not in a group).</span>
            </p>
          )}

          <div className="flex flex-col gap-1.5">
            <span className="text-small text-text-3">Temporary password</span>
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded-xs border border-border bg-raised px-3 py-1.5 font-mono text-[17px] tracking-wider text-text select-all">
                {account.tempPassword}
              </code>
              <CopyButton text={account.tempPassword} label="Copy password" />
            </div>
          </div>

          <dl className="grid grid-cols-[minmax(120px,auto)_1fr] gap-x-4 gap-y-2 text-[13.5px] max-sm:grid-cols-1 max-sm:gap-y-0.5">
            {facts.map((f) => (
              <div key={f.label} className="contents">
                <dt className="text-text-3 max-sm:pt-1.5">{f.label}</dt>
                <dd className="min-w-0 break-words text-text">{f.value}</dd>
              </div>
            ))}
          </dl>

          <p className="text-small text-text-2">
            The password is shown only now. If it&apos;s lost, use &ldquo;Send a new temporary password&rdquo;.
          </p>
        </div>

        <DialogFooter>
          <CopyButton text={accountDetailsText(account)} label="Copy all details" />
          <Button type="button" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Copied" : label}
    </Button>
  );
}
