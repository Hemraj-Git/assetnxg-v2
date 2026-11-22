"use client";

import { useState } from "react";
import { Check, Copy, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";

/** A temporary password shown once to the Admin, when the email with the
 *  sign-in details couldn't be sent (owner, 22-11-2026). */
export function TempPasswordNotice({ email, password }: { email?: string; password: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div role="status" className="flex flex-col gap-2 rounded-sm border border-warning/40 bg-warning-tint px-3 py-2.5 text-small text-warning-ink">
      <span className="flex items-center gap-1.5 font-semibold">
        <KeyRound aria-hidden className="size-4" /> Temporary password{email ? ` for ${email}` : ""}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <code className="rounded-xs border border-warning/40 bg-surface px-2 py-1 font-mono text-[15px] tracking-wide text-text select-all">{password}</code>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(password);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <span>It is shown only now. Share it privately (not in a group). It works for 7 days, and they choose their own password when they first sign in.</span>
    </div>
  );
}
