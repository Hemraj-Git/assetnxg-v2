"use client";

import { useState } from "react";
import { FormProvider } from "react-hook-form";
import { z } from "zod";
import { FormDate, FormText, FormTextarea } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { optionalDisplayDate } from "@/lib/schemas/common";

type Field = { key: string; label: string; initial: string; required?: boolean; placeholder?: string; multiline?: boolean; date?: boolean };

/** The rules for a SimpleDialog's fields: required ones filled, dates
 *  DD-MM-YYYY, notes up to 300 characters. */
function simpleSchema(fields: readonly Field[]) {
  const shape: Record<string, z.ZodType<string, string>> = {};
  for (const f of fields) {
    let s: z.ZodType<string, string> = f.date ? optionalDisplayDate() : f.multiline ? z.string().max(300, "Keep it under 300 characters.") : z.string();
    if (f.required) s = s.refine((v) => v.trim().length > 0, "Needed.");
    shape[f.key] = s;
  }
  return z.object(shape);
}

/** A short confirm-with-a-few-fields dialog (React Hook Form: each field
 *  shows its own problem). */
export function SimpleDialog({
  title,
  description,
  fields,
  button,
  destructive,
  pending,
  onClose,
  onConfirm,
  extra,
}: {
  title: string;
  description: string;
  fields: Field[];
  button: string;
  destructive?: boolean;
  pending: boolean;
  onClose: () => void;
  onConfirm: (values: Record<string, string>) => void;
  extra?: React.ReactNode;
}) {
  const [schema] = useState(() => simpleSchema(fields));
  const form = useZodForm<Record<string, string>>(schema, Object.fromEntries(fields.map((f) => [f.key, f.initial])));
  const submit = form.handleSubmit((values) => onConfirm(values));
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <FormProvider {...form}>
          <DialogHeader>
            <DialogTitle className="text-card-title">{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            {extra}
            {fields.map((f) =>
              f.multiline ? (
                <FormTextarea key={f.key} label={f.label} name={f.key} rows={3} maxLength={300} />
              ) : f.date ? (
                <FormDate key={f.key} label={f.label} name={f.key} optional={!f.required} />
              ) : (
                <FormText key={f.key} label={f.label} name={f.key} placeholder={f.placeholder} optional={!f.required} />
              ),
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              Back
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
