"use client";

import type { ReactNode } from "react";
import { FormProvider } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormTextarea } from "./fields";
import { reasonSchema, type ReasonValues } from "@/lib/schemas/common";
import { useZodForm } from "./use-zod-form";

/** "Say why" before an action (reject, send back, withdraw, select…), with
 *  React Hook Form: the reason is checked as it is typed. */
export function ReasonDialog({
  title,
  description,
  label,
  placeholder,
  required,
  button,
  destructive,
  max = 500,
  requiredMessage = "Say why, for the record.",
  backLabel = "Cancel",
  pending,
  onClose,
  onConfirm,
}: {
  title: string;
  description: ReactNode;
  label: string;
  placeholder?: string;
  required?: boolean;
  button: string;
  destructive?: boolean;
  /** Longest reason, in characters (default 500). */
  max?: number;
  /** Shown when a required reason is left empty. */
  requiredMessage?: string;
  /** The button that closes it without acting (default "Cancel"). */
  backLabel?: string;
  pending: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const form = useZodForm<ReasonValues>(reasonSchema(Boolean(required), max, requiredMessage), { reason: "" });
  const submit = form.handleSubmit((v) => onConfirm(v.reason));
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <FormProvider {...form}>
          <DialogHeader>
            <DialogTitle className="text-card-title">{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <FormTextarea label={label} name="reason" optional={!required} rows={3} maxLength={max} placeholder={placeholder} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              {backLabel}
            </Button>
            <Button type="button" variant={destructive ? "destructive" : "default"} loading={pending} onClick={() => void submit()}>
              {button}
            </Button>
          </DialogFooter>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
