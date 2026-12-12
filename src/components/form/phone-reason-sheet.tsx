"use client";

import type { ReactNode } from "react";
import { FormProvider } from "react-hook-form";
import { BottomSheet, Button } from "@/components/field";
import { reasonSchema, type ReasonValues } from "@/lib/schemas/common";
import { PhoneTextArea } from "./phone-fields";
import { useZodForm } from "./use-zod-form";

/** The phone's "say why" sheet (approve, send back, reject, withdraw), with
 *  React Hook Form: the reason is checked as it is typed. */
export function PhoneReasonSheet({
  title,
  intro,
  label,
  hint,
  required,
  requiredMessage = "Say why, so they know what to change.",
  max = 1000,
  button,
  destructive,
  busy,
  onClose,
  onConfirm,
}: {
  title: string;
  intro?: ReactNode;
  label: string;
  hint?: ReactNode;
  required: boolean;
  requiredMessage?: string;
  max?: number;
  button: string;
  destructive?: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const form = useZodForm<ReasonValues>(reasonSchema(required, max, requiredMessage), { reason: "" });
  const confirm = form.handleSubmit((v) => onConfirm(v.reason));
  return (
    <BottomSheet title={title} onClose={() => !busy && onClose()} preventClose={busy}>
      <FormProvider {...form}>
        <div className="flex flex-col gap-4">
          {intro}
          <PhoneTextArea name="reason" label={label} required={required} rows={3} maxLength={max} hint={hint} />
          <Button variant={destructive ? "destructive" : "primary"} loading={busy} onClick={() => void confirm()}>
            {button}
          </Button>
        </div>
      </FormProvider>
    </BottomSheet>
  );
}
