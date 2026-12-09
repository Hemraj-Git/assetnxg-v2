"use client";

import { useState } from "react";
import { Check, ChevronDown, Plus, X } from "lucide-react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { inputClass } from "@/components/ui/field";
import { cn } from "cn";

export type PickerOption = { value: string; label: string; hint?: string };

/**
 * A dropdown to choose several from a list, with search, the chosen ones as
 * removable chips, and an "Add new…" entry at the bottom (owner, 10-12-2026:
 * choosing a sub-category's templates). It sends nothing itself: the caller
 * renders the hidden inputs.
 */
export function MultiPicker({
  id,
  label,
  options,
  value,
  onChange,
  placeholder = "Choose…",
  searchPlaceholder = "Search",
  empty = "Nothing matches.",
  addLabel,
  onAdd,
  help,
}: {
  id: string;
  label: string;
  options: readonly PickerOption[];
  value: readonly string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  empty?: string;
  /** "Add a new template": shown at the bottom of the list. */
  addLabel?: string;
  onAdd?: () => void;
  help?: string;
}) {
  const [open, setOpen] = useState(false);
  const chosen = value.map((v) => options.find((o) => o.value === v)).filter((o): o is PickerOption => Boolean(o));
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span id={`${id}-label`} className="text-[13px] leading-[18px] font-medium">
        {label}
      </span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            id={id}
            aria-labelledby={`${id}-label`}
            aria-haspopup="listbox"
            aria-expanded={open}
            className={cn(inputClass, "flex h-auto min-h-9 cursor-pointer items-center gap-1.5 py-1 text-left")}
          >
            <span className="flex min-w-0 flex-1 flex-wrap gap-1">
              {chosen.length === 0 ? (
                <span className="py-0.5 text-text-3">{placeholder}</span>
              ) : (
                chosen.map((o) => (
                  <span key={o.value} className="inline-flex max-w-full items-center gap-1 rounded-xs bg-primary-weak px-1.5 py-0.5 text-[12.5px] text-primary-ink">
                    <span className="truncate">{o.label}</span>
                    <span
                      role="button"
                      tabIndex={-1}
                      aria-label={`Remove ${o.label}`}
                      onPointerDown={(e) => {
                        // Remove without opening the list.
                        e.preventDefault();
                        e.stopPropagation();
                        toggle(o.value);
                      }}
                      className="rounded-xs hover:bg-primary/15"
                    >
                      <X aria-hidden className="size-3" />
                    </span>
                  </span>
                ))
              )}
            </span>
            <ChevronDown aria-hidden className="size-4 flex-none text-text-3" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-64 p-0">
          <Command>
            <CommandInput placeholder={searchPlaceholder} />
            <CommandList className="max-h-64">
              <CommandEmpty>{empty}</CommandEmpty>
              <CommandGroup>
                {options.map((o) => {
                  const on = value.includes(o.value);
                  return (
                    <CommandItem key={o.value} value={`${o.label} ${o.hint ?? ""} ${o.value}`} onSelect={() => toggle(o.value)} aria-selected={on}>
                      <span className={cn("flex size-4 flex-none items-center justify-center rounded-xs border", on ? "border-primary bg-primary text-on-primary" : "border-border-strong")}>
                        {on && <Check aria-hidden className="size-3 text-on-primary" />}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate">{o.label}</span>
                        {o.hint && <span className="text-xs text-text-3">{o.hint}</span>}
                      </span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
              {onAdd && addLabel && (
                <>
                  <CommandSeparator />
                  <CommandGroup>
                    <CommandItem
                      value={`__add__ ${addLabel}`}
                      onSelect={() => {
                        setOpen(false);
                        onAdd();
                      }}
                      className="font-medium text-primary-ink"
                    >
                      <Plus aria-hidden className="text-primary-ink" /> {addLabel}
                    </CommandItem>
                  </CommandGroup>
                </>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {help && <p className="text-xs leading-4 text-text-3">{help}</p>}
    </div>
  );
}
