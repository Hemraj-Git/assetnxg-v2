"use client";

import type { ComponentProps, ReactNode } from "react";
import { Controller, get, useFormContext, useFormState } from "react-hook-form";
import { DateField } from "@/components/ui/date-field";
import { FormMessage, SelectField, TextField, inputClass } from "@/components/ui/field";
import { cn } from "cn";

// The shared fields (canvas · Controls), wired to React Hook Form: put them
// inside <FormProvider {...form}> and give each the field's name. Each shows
// its own error under it. Same look and accessibility as the plain fields.

/** The error message for one field (re-renders only when it changes). */
export function useFieldError(name: string): string | undefined {
  const { errors } = useFormState({ name });
  const e = get(errors, name) as { message?: unknown } | undefined;
  return typeof e?.message === "string" ? e.message : undefined;
}

type Base = { name: string; label: string; help?: ReactNode; optional?: boolean; className?: string };

export function FormText({ name, label, help, optional, className, ...input }: Base & Omit<ComponentProps<"input">, "name"> & { suffix?: ReactNode }) {
  const { register } = useFormContext();
  const error = useFieldError(name);
  return <TextField label={label} help={help} optional={optional} className={className} error={error} {...input} {...register(name)} />;
}

export function FormSelect({
  name,
  label,
  help,
  optional,
  className,
  options,
  ...select
}: Base & Omit<ComponentProps<"select">, "name"> & { options: readonly { value: string; label: string }[] }) {
  const { register } = useFormContext();
  const error = useFieldError(name);
  return <SelectField label={label} help={help} optional={optional} className={className} error={error} options={options} {...select} {...register(name)} />;
}

/** A date typed DD-MM-YYYY or picked from the calendar. */
export function FormDate({ name, label, help, optional, className, min, max, timeZone, disabled }: Base & { min?: string; max?: string; timeZone?: string; disabled?: boolean }) {
  const { control } = useFormContext();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <DateField
          label={label}
          name={name}
          help={help}
          optional={optional}
          className={className}
          min={min}
          max={max}
          timeZone={timeZone}
          disabled={disabled}
          error={fieldState.error?.message}
          value={(field.value as string | undefined) ?? ""}
          onChange={field.onChange}
          onBlur={field.onBlur}
          ref={field.ref}
        />
      )}
    />
  );
}

export function FormTextarea({ name, label, help, optional, className, rows = 3, ...area }: Base & Omit<ComponentProps<"textarea">, "name">) {
  const { register } = useFormContext();
  const error = useFieldError(name);
  const helpId = help ? `${name}-help` : undefined;
  const errorId = error ? `${name}-error` : undefined;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={name} className="flex items-baseline gap-1.5 text-[13px] leading-[18px] font-medium text-text">
        {label}
        {optional && <span className="text-xs font-normal text-text-3">(optional)</span>}
      </label>
      <textarea
        id={name}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={[errorId, helpId].filter(Boolean).join(" ") || undefined}
        className={cn(inputClass, "h-auto min-h-16 py-2")}
        {...area}
        {...register(name)}
      />
      {error && (
        <p id={errorId} className="text-xs leading-4 font-medium text-danger dark:text-danger-ink">
          {error}
        </p>
      )}
      {help && !error && (
        <p id={helpId} className="text-xs leading-4 text-text-3">
          {help}
        </p>
      )}
    </div>
  );
}

/** A tick box with a title and an optional line under it. */
export function FormCheckbox({ name, label, description, disabled }: { name: string; label: ReactNode; description?: ReactNode; disabled?: boolean }) {
  const { register } = useFormContext();
  return (
    <label htmlFor={name} className="flex items-start gap-2 text-[13.5px]">
      <input id={name} type="checkbox" disabled={disabled} className="mt-0.5 accent-(--color-primary)" {...register(name)} />
      <span>
        {label}
        {description && <span className="block text-xs text-text-3">{description}</span>}
      </span>
    </label>
  );
}

/** The form's own message: what the server said (form.setError("root.server")). */
export function FormRootError({ fallback }: { fallback?: string | null }) {
  const { errors } = useFormState();
  const message = (errors.root?.server?.message as string | undefined) ?? fallback ?? null;
  return message ? <FormMessage tone="error">{message}</FormMessage> : null;
}
