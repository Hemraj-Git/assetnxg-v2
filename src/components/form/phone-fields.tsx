"use client";

import type { ComponentProps } from "react";
import { Controller, useFormContext } from "react-hook-form";
import { DateField, SelectField, TextAreaField, TextField } from "@/components/field";
import { useFieldError } from "./fields";

// The phone app's fields (src/components/field), wired to React Hook Form
// like the desk's in ./fields: inside <FormProvider {...form}>, give each the
// field's name; each shows its own error.

type Named = { name: string };

export function PhoneText({ name, onChange, onBlur, ...input }: Named & Omit<ComponentProps<typeof TextField>, "name" | "error">) {
  const { register } = useFormContext();
  const error = useFieldError(name);
  return <TextField error={error} {...input} {...register(name, { onChange, onBlur })} />;
}

export function PhoneTextArea({ name, onChange, onBlur, ...area }: Named & Omit<ComponentProps<typeof TextAreaField>, "name" | "error">) {
  const { register } = useFormContext();
  const error = useFieldError(name);
  return <TextAreaField error={error} {...area} {...register(name, { onChange, onBlur })} />;
}

export function PhoneSelect({ name, onChange, ...select }: Named & Omit<ComponentProps<typeof SelectField>, "name" | "error" | "value">) {
  const { control } = useFormContext();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <SelectField
          {...select}
          error={fieldState.error?.message}
          name={name}
          value={(field.value as string | undefined) ?? ""}
          onChange={(e) => {
            field.onChange(e.target.value);
            onChange?.(e);
          }}
          onBlur={field.onBlur}
        />
      )}
    />
  );
}

export function PhoneDate({ name, ...date }: Named & Omit<ComponentProps<typeof DateField>, "name" | "error" | "value" | "onChange">) {
  const { control } = useFormContext();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <DateField {...date} error={fieldState.error?.message} value={(field.value as string | undefined) ?? ""} onChange={field.onChange} onBlur={field.onBlur} />
      )}
    />
  );
}
