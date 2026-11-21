"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TextField } from "@/components/ui/field";
import { MONTHS, WEEKDAYS, monthGrid, shiftMonth } from "@/lib/calendar";
import { formatDate, parseDisplayDate, todayIso } from "@/lib/dates";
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
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<{ year: number; month: number; today: string } | null>(null);

  const openCalendar = (o: boolean) => {
    setOpen(o);
    if (!o) return;
    const today = todayIso(timeZone);
    const shown = parseDisplayDate(text) ?? today;
    setView({ year: Number(shown.slice(0, 4)), month: Number(shown.slice(5, 7)) - 1, today });
  };
  const selected = parseDisplayDate(text);
  const allowed = (iso: string) => (!min || iso >= min) && (!max || iso <= max);
  const thisYear = view ? Number(view.today.slice(0, 4)) : 2026;
  const years = Array.from({ length: 61 }, (_, i) => thisYear - 50 + i);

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
      suffix={
        <Popover open={open} onOpenChange={openCalendar}>
          <PopoverTrigger asChild>
            <button type="button" disabled={disabled} aria-label={`Pick ${label.toLowerCase()} from a calendar`} className="-mx-1 flex size-7 items-center justify-center rounded-xs text-text-2 hover:bg-surface hover:text-text disabled:opacity-50">
              <CalendarDays aria-hidden className="size-4" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-[296px] p-3">
            {view && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-1">
                  <button type="button" aria-label="Previous month" onClick={() => setView({ ...view, ...shiftMonth(view.year, view.month, -1) })} className="flex size-7 items-center justify-center rounded-xs hover:bg-sunken">
                    <ChevronLeft aria-hidden className="size-4" />
                  </button>
                  <select aria-label="Month" value={view.month} onChange={(e) => setView({ ...view, month: Number(e.target.value) })} className="h-7 flex-1 rounded-xs border border-border bg-surface px-1 text-[13px]">
                    {MONTHS.map((m, i) => (
                      <option key={m} value={i}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <select aria-label="Year" value={view.year} onChange={(e) => setView({ ...view, year: Number(e.target.value) })} className="h-7 w-[76px] rounded-xs border border-border bg-surface px-1 text-[13px]">
                    {(years.includes(view.year) ? years : [view.year, ...years]).map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                  <button type="button" aria-label="Next month" onClick={() => setView({ ...view, ...shiftMonth(view.year, view.month, 1) })} className="flex size-7 items-center justify-center rounded-xs hover:bg-sunken">
                    <ChevronRight aria-hidden className="size-4" />
                  </button>
                </div>
                <table className="w-full table-fixed text-center text-[13px]" role="grid" aria-label={`${MONTHS[view.month]} ${view.year}`}>
                  <thead>
                    <tr>
                      {WEEKDAYS.map((d) => (
                        <th key={d} scope="col" className="pb-1 text-xs font-normal text-text-3">
                          {d}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {monthGrid(view.year, view.month).map((week) => (
                      <tr key={week[0].iso}>
                        {week.map((d) => {
                          const isSel = d.iso === selected;
                          const ok = allowed(d.iso);
                          return (
                            <td key={d.iso} className="p-0.5">
                              <button
                                type="button"
                                disabled={!ok}
                                aria-pressed={isSel}
                                aria-label={formatDate(d.iso)}
                                onClick={() => {
                                  set(formatDate(d.iso));
                                  setOpen(false);
                                }}
                                className={cn(
                                  "h-8 w-full rounded-xs tabular-nums",
                                  isSel ? "bg-primary font-semibold text-on-primary" : "hover:bg-sunken",
                                  !isSel && !d.inMonth && "text-text-3",
                                  !isSel && d.iso === view.today && "font-semibold text-primary-ink ring-1 ring-primary/40",
                                  !ok && "cursor-not-allowed opacity-35 hover:bg-transparent",
                                )}
                              >
                                {d.day}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex justify-between">
                  <button
                    type="button"
                    disabled={!allowed(view.today)}
                    onClick={() => {
                      set(formatDate(view.today));
                      setOpen(false);
                    }}
                    className="rounded-xs px-2 py-1 text-[13px] font-medium text-primary-ink hover:bg-sunken disabled:opacity-40"
                  >
                    Today
                  </button>
                  {optional && text && (
                    <button
                      type="button"
                      onClick={() => {
                        set("");
                        setOpen(false);
                      }}
                      className="rounded-xs px-2 py-1 text-[13px] text-text-2 hover:bg-sunken"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            )}
          </PopoverContent>
        </Popover>
      }
    />
  );
}
