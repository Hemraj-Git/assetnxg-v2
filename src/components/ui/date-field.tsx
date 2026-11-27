"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { CalendarButton } from "@/components/ui/date-calendar";
import { TextField, inputClass } from "@/components/ui/field";
import { cn } from "cn";

// A date field: type DD-MM-YYYY, or pick from the calendar. The value sent
// with the form stays DD-MM-YYYY (the server reads it as before).

type Props = Omit<ComponentProps<"input">, "value" | "defaultValue" | "onChange" | "type"> & {
  label: string;
  name: string;
  help?: ReactNode;
  error?: string | null;
  optional?: boolean;
  /** DD-MM-YYYY. */
  defaultValue?: string;
  /** Controlled value, DD-MM-YYYY. */
  value?: string;
  onChange?: (value: string) => void;
  /** Earliest and latest days that can be picked, YYYY-MM-DD. */
  min?: string;
  max?: string;
  timeZone?: string;
};

export function DateField({ label, name, help, error, optional, defaultValue, value, onChange, min, max, timeZone, className, disabled, ...rest }: Props) {
  const [own, setOwn] = useState(defaultValue ?? "");
  const text = value ?? own;
  const set = (v: string) => {
    if (value === undefined) setOwn(v);
    onChange?.(v);
  };

  return (
    <TextField
      label={label}
      name={name}
      help={help}
      error={error}
      optional={optional}
      className={className}
      disabled={disabled}
      placeholder="DD-MM-YYYY"
      inputMode="numeric"
      autoComplete="off"
      maxLength={10}
      value={text}
      onChange={(e) => set(e.target.value)}
      {...rest}
      suffix={<CalendarButton value={text} onPick={set} label={label} min={min} max={max} optional={optional} disabled={disabled} timeZone={timeZone} />}
    />
  );
}

/** A bare date box (no label row) with the calendar, for compact places such
 *  as a report's From / To or a grid's "Go to date". */
export function DateInput({
  id,
  label,
  value,
  onChange,
  optional,
  min,
  max,
  timeZone,
  className,
}: {
  id?: string;
  /** For the box's and the button's accessible names. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  optional?: boolean;
  min?: string;
  max?: string;
  timeZone?: string;
  className?: string;
}) {
  return (
    <span className={cn("relative inline-flex", className)}>
      <input
        id={id}
        aria-label={id ? undefined : label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode="numeric"
        autoComplete="off"
        maxLength={10}
        placeholder="DD-MM-YYYY"
        className={cn(inputClass, "h-9 w-full pr-9")}
      />
      <span className="absolute inset-y-0 right-2 flex items-center">
        <CalendarButton value={value} onPick={onChange} label={label} min={min} max={max} optional={optional} timeZone={timeZone} />
      </span>
    </span>
  );
}
