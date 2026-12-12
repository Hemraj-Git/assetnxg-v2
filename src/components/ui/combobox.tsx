"use client";

import { forwardRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { inputClass } from "@/components/ui/field";
import { cn } from "cn";

export type ComboboxOption = { value: string; label: string; hint?: string };

/**
 * Choose one from a long list by typing part of it: time zones, currencies
 * (owner, 11-12-2026: full, searchable lists in the console). The same
 * label, help and error as the other fields.
 */
export const ComboboxField = forwardRef<
  HTMLButtonElement,
  {
    name: string;
    label: string;
    options: readonly ComboboxOption[];
    value: string;
    onChange: (value: string) => void;
    onBlur?: () => void;
    help?: React.ReactNode;
    error?: string | null;
    optional?: boolean;
    className?: string;
    placeholder?: string;
    searchPlaceholder?: string;
    empty?: string;
  }
>(function ComboboxField(
  { name, label, options, value, onChange, onBlur, help, error, optional, className, placeholder = "Choose…", searchPlaceholder = "Type to search", empty = "Nothing matches." },
  ref,
) {
  const [open, setOpen] = useState(false);
  const chosen = options.find((o) => o.value === value);
  const helpId = help ? `${name}-help` : undefined;
  const errorId = error ? `${name}-error` : undefined;
  const describedBy = [errorId, helpId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={name} className="flex items-baseline gap-1.5 text-[13px] leading-[18px] font-medium text-text">
        {label}
        {optional && <span className="text-xs font-normal text-text-3">(optional)</span>}
      </label>
      <Popover
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) onBlur?.();
        }}
      >
        <PopoverTrigger asChild>
          <button
            ref={ref}
            type="button"
            id={name}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-describedby={describedBy}
            className={cn(inputClass, "flex cursor-pointer items-center gap-1.5 text-left")}
          >
            <span className={cn("min-w-0 flex-1 truncate", !chosen && "text-text-3")}>{chosen ? chosen.label : value || placeholder}</span>
            <ChevronDown aria-hidden className="size-4 flex-none text-text-3" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-72 p-0">
          <Command>
            <CommandInput placeholder={searchPlaceholder} />
            <CommandList className="max-h-72">
              <CommandEmpty>{empty}</CommandEmpty>
              <CommandGroup>
                {options.map((o) => (
                  <CommandItem
                    key={o.value}
                    value={`${o.label} ${o.hint ?? ""} ${o.value}`}
                    onSelect={() => {
                      onChange(o.value);
                      setOpen(false);
                      onBlur?.();
                    }}
                    aria-selected={o.value === value}
                  >
                    <Check aria-hidden className={cn("size-4 flex-none", o.value === value ? "opacity-100" : "opacity-0")} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate">{o.label}</span>
                      {o.hint && <span className="text-xs text-text-3">{o.hint}</span>}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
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
});
