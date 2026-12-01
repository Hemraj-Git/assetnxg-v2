"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TextField, inputClass } from "@/components/ui/field";
import { cn } from "cn";

type Field = { key: string; label: string; initial: string; required?: boolean; placeholder?: string; multiline?: boolean; date?: boolean };

/** A short confirm-with-a-few-fields dialog. */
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
  const [values, setValues] = useState<Record<string, string>>(Object.fromEntries(fields.map((f) => [f.key, f.initial])));
  const [tried, setTried] = useState(false);
  const missing = fields.some((f) => f.required && !values[f.key]?.trim());
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="text-card-title">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {extra}
          {fields.map((f) =>
            f.multiline ? (
              <div key={f.key} className="flex flex-col gap-1.5">
                <label htmlFor={`sd-${f.key}`} className="text-[13px] font-medium">
                  {f.label}
                </label>
                <textarea
                  id={`sd-${f.key}`}
                  rows={3}
                  maxLength={300}
                  value={values[f.key]}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  aria-invalid={tried && f.required && !values[f.key].trim() ? true : undefined}
                  className={cn(inputClass, "h-auto min-h-20 py-2")}
                />
              </div>
            ) : f.date ? (
              <DateField
                key={f.key}
                label={f.label}
                name={`sd-${f.key}`}
                value={values[f.key]}
                onChange={(x) => setValues((v) => ({ ...v, [f.key]: x }))}
                error={tried && f.required && !values[f.key].trim() ? "Needed." : undefined}
              />
            ) : (
              <TextField
                key={f.key}
                label={f.label}
                name={`sd-${f.key}`}
                placeholder={f.placeholder}
                value={values[f.key]}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                error={tried && f.required && !values[f.key].trim() ? "Needed." : undefined}
              />
            ),
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Back
          </Button>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            loading={pending}
            onClick={() => {
              setTried(true);
              if (!missing) onConfirm(values);
            }}
          >
            {button}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
