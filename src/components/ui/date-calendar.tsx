"use client";

import { useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { MONTHS, WEEKDAYS, monthGrid, shiftMonth } from "@/lib/calendar";
import { formatDate, parseDisplayDate, todayIso } from "@/lib/dates";
import { cn } from "cn";

// The calendar behind every date field: a button that opens a month to pick
// from. The value stays the DD-MM-YYYY text people can also type. "touch"
// is the field app's size (40px days, a bigger button).

type CalendarProps = {
  /** What the field says, DD-MM-YYYY (or anything typed). */
  value: string;
  onPick: (value: string) => void;
  /** Field label, for the button's name: "Pick due date from a calendar". */
  label: string;
  /** Earliest and latest days that can be picked, YYYY-MM-DD. */
  min?: string;
  max?: string;
  /** Offers "Clear". */
  optional?: boolean;
  disabled?: boolean;
  timeZone?: string;
  size?: "desk" | "touch";
  className?: string;
};

export function CalendarButton({ value, onPick, label, min, max, optional, disabled, timeZone, size = "desk", className }: CalendarProps) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<{ year: number; month: number; today: string } | null>(null);
  const touch = size === "touch";

  const openCalendar = (o: boolean) => {
    setOpen(o);
    if (!o) return;
    const today = todayIso(timeZone);
    const shown = parseDisplayDate(value) ?? today;
    setView({ year: Number(shown.slice(0, 4)), month: Number(shown.slice(5, 7)) - 1, today });
  };
  const pick = (v: string) => {
    onPick(v);
    setOpen(false);
  };
  const selected = parseDisplayDate(value);
  const allowed = (iso: string) => (!min || iso >= min) && (!max || iso <= max);
  const thisYear = view ? Number(view.today.slice(0, 4)) : 2026;
  const years = Array.from({ length: 61 }, (_, i) => thisYear - 50 + i);

  return (
    <Popover open={open} onOpenChange={openCalendar}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={`Pick ${label.toLowerCase()} from a calendar`}
          className={cn(
            "flex items-center justify-center text-text-2 hover:text-text disabled:opacity-50",
            touch ? "size-12 rounded-md hover:bg-sunken" : "-mx-1 size-7 rounded-xs hover:bg-surface",
            className,
          )}
        >
          <CalendarDays aria-hidden className={touch ? "size-5" : "size-4"} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className={cn("p-3", touch ? "w-[332px]" : "w-[296px]")}>
        {view && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => setView({ ...view, ...shiftMonth(view.year, view.month, -1) })}
                className={cn("flex items-center justify-center rounded-xs hover:bg-sunken", touch ? "size-10" : "size-7")}
              >
                <ChevronLeft aria-hidden className="size-4" />
              </button>
              <select
                aria-label="Month"
                value={view.month}
                onChange={(e) => setView({ ...view, month: Number(e.target.value) })}
                className={cn("flex-1 rounded-xs border border-border bg-surface px-1", touch ? "h-10 text-sm" : "h-7 text-[13px]")}
              >
                {MONTHS.map((m, i) => (
                  <option key={m} value={i}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                aria-label="Year"
                value={view.year}
                onChange={(e) => setView({ ...view, year: Number(e.target.value) })}
                className={cn("rounded-xs border border-border bg-surface px-1", touch ? "h-10 w-[84px] text-sm" : "h-7 w-[76px] text-[13px]")}
              >
                {(years.includes(view.year) ? years : [view.year, ...years]).map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => setView({ ...view, ...shiftMonth(view.year, view.month, 1) })}
                className={cn("flex items-center justify-center rounded-xs hover:bg-sunken", touch ? "size-10" : "size-7")}
              >
                <ChevronRight aria-hidden className="size-4" />
              </button>
            </div>
            <table className={cn("w-full table-fixed text-center", touch ? "text-sm" : "text-[13px]")} role="grid" aria-label={`${MONTHS[view.month]} ${view.year}`}>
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
                            onClick={() => pick(formatDate(d.iso))}
                            className={cn(
                              "w-full rounded-xs tabular-nums",
                              touch ? "h-10" : "h-8",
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
                onClick={() => pick(formatDate(view.today))}
                className={cn("rounded-xs px-2 font-medium text-primary-ink hover:bg-sunken disabled:opacity-40", touch ? "py-2 text-sm" : "py-1 text-[13px]")}
              >
                Today
              </button>
              {optional && value && (
                <button
                  type="button"
                  onClick={() => pick("")}
                  className={cn("rounded-xs px-2 text-text-2 hover:bg-sunken", touch ? "py-2 text-sm" : "py-1 text-[13px]")}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
