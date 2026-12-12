"use client";

import type { ComponentProps, ReactNode } from "react";
import { Controller, get, useFormContext, useFormState, type Control, type FieldValues, type Path } from "react-hook-form";
import { ComboboxField, type ComboboxOption } from "@/components/ui/combobox";
import { DateField } from "@/components/ui/date-field";
import { FormMessage, SelectField, TextField, inputClass } from "@/components/ui/field";
import { cn } from "cn";

// The shared fields (canvas · Controls), wired to React Hook Form: put them
// inside <FormProvider {...form}> and give each the field's name. Each shows
// its own error under it. Same look and accessibility as the plain fields.

/** The error message for one field (re-renders only when it changes). */
export function useFieldError<T extends FieldValues = FieldValues, U extends FieldValues = T>(name: string, control?: Control<T, unknown, U>): string | undefined {
  // In the component that renders <FormProvider> itself, pass the form's control.
  const { errors } = useFormState<T, U>({ name: name as Path<T>, control });
  // A list's own error (e.g. "add at least one") sits under .root once its rows are on screen.
  const e = get(errors, name) as { message?: unknown; root?: { message?: unknown } } | undefined;
  const message = e?.message ?? e?.root?.message;
  return typeof message === "string" ? message : undefined;
}

type Base = { name: string; label: string; help?: ReactNode; optional?: boolean; className?: string };

export function FormText({ name, label, help, optional, className, onChange, onBlur, ...input }: Base & Omit<ComponentProps<"input">, "name"> & { suffix?: ReactNode }) {
  const { register } = useFormContext();
  const error = useFieldError(name);
  // A passed onChange / onBlur runs as well as the form's own.
  return <TextField label={label} help={help} optional={optional} className={className} error={error} {...input} {...register(name, { onChange, onBlur })} />;
}

export function FormSelect({
  name,
  label,
  help,
  optional,
  className,
  options,
  onChange,
  onBlur,
  ...select
}: Base & Omit<ComponentProps<"select">, "name"> & { options: readonly { value: string; label: string }[] }) {
  const { register } = useFormContext();
  const error = useFieldError(name);
  // A passed onChange / onBlur runs as well as the form's own.
  return <SelectField label={label} help={help} optional={optional} className={className} error={error} options={options} {...select} {...register(name, { onChange, onBlur })} />;
}

/** One choice from a long list, found by typing (time zones, currencies). */
export function FormCombobox({
  name,
  label,
  help,
  optional,
  className,
  options,
  placeholder,
  searchPlaceholder,
}: Base & { options: readonly ComboboxOption[]; placeholder?: string; searchPlaceholder?: string }) {
  const { control } = useFormContext();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <ComboboxField
          name={name}
          label={label}
          help={help}
          optional={optional}
          className={className}
          options={options}
          placeholder={placeholder}
          searchPlaceholder={searchPlaceholder}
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

/** A list of tick boxes whose value is the ticked options' values (string[]). */
export function FormCheckList({
  name,
  legend,
  options,
  className,
  empty,
  help,
  boxed = false,
  showError = true,
}: {
  name: string;
  /** Off when several lists share one value and the error shows once below them. */
  showError?: boolean;
  /** Each choice in its own bordered row, like CheckboxRow. */
  boxed?: boolean;
  legend: ReactNode;
  options: readonly { value: string; label: ReactNode; description?: ReactNode }[];
  className?: string;
  empty?: ReactNode;
  help?: ReactNode;
}) {
  const error = useFieldError(name);
  return (
    <fieldset className="flex flex-col gap-1.5" aria-invalid={error ? true : undefined}>
      <legend className="mb-1 text-[13px] font-medium">{legend}</legend>
      {options.length === 0 ? (
        empty
      ) : (
        <Controller
          name={name}
          render={({ field }) => {
            const ticked: string[] = Array.isArray(field.value) ? field.value : [];
            return (
              <div className={cn("grid gap-1.5 sm:grid-cols-2", className)}>
                {options.map((o) => (
                  <label
                    key={o.value}
                    className={
                      boxed
                        ? "flex cursor-pointer items-start gap-3 rounded-sm border border-border bg-surface px-3 py-2.5 hover:bg-sunken has-checked:border-primary has-checked:bg-primary-weak"
                        : "flex items-start gap-2 text-[13px]"
                    }
                  >
                    <input
                      type="checkbox"
                      checked={ticked.includes(o.value)}
                      onChange={(e) => field.onChange(e.target.checked ? [...ticked, o.value] : ticked.filter((x) => x !== o.value))}
                      onBlur={field.onBlur}
                      className={boxed ? "mt-0.5 size-4 flex-none cursor-pointer accent-(--color-primary)" : "mt-0.5 accent-(--color-primary)"}
                    />
                    <span className={boxed ? "flex min-w-0 flex-col" : undefined}>
                      {boxed ? <span className="text-[13.5px] font-medium">{o.label}</span> : o.label}
                      {o.description && <span className="block text-xs text-text-3">{o.description}</span>}
                    </span>
                  </label>
                ))}
              </div>
            );
          }}
        />
      )}
      {showError && error && <p className="text-xs leading-4 font-medium text-danger dark:text-danger-ink">{error}</p>}
      {help && !(showError && error) && <p className="text-xs text-text-3">{help}</p>}
    </fieldset>
  );
}
