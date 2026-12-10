import { Check, Clock, X } from "lucide-react";
import type { JourneyStep } from "@/lib/purchase-file";
import { cn } from "cn";

/** Where a purchase stands, the same for everyone (owner, 10-12-2026):
 *  done steps ticked, the current one with who it waits for, later ones muted. */
export function JourneyBar({ steps }: { steps: JourneyStep[] }) {
  // On a phone six names don't fit side by side: bars only, and one line
  // under them for the step it is at (screen readers still get every step).
  const at = steps.findIndex((s) => s.state === "current" || s.state === "stopped");
  const now = at >= 0 ? steps[at] : null;
  const caption = !now
    ? "All done"
    : now.state === "stopped"
      ? `Stopped at ${now.label}`
      : `Now: ${now.label} · step ${at + 1} of ${steps.length}${now.note ? ` · ${now.note}` : ""}`;
  return (
    <section aria-label="Where it stands" className="rounded-md border border-border bg-surface px-4 pt-4 pb-3.5 max-sm:px-3">
      <ol className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s) => (
          <li key={s.key} aria-current={s.state === "current" ? "step" : undefined} className="flex min-w-0 flex-col gap-1.5">
            <span
              aria-hidden
              className={cn(
                "h-1 rounded-full",
                s.state === "done" && "bg-success",
                s.state === "current" && "bg-primary",
                s.state === "stopped" && "bg-danger",
                s.state === "todo" && "bg-border",
              )}
            />
            <span className={cn("flex items-center gap-1.5 text-[13px] font-semibold max-sm:sr-only", s.state === "todo" ? "text-text-3" : "text-text")}>
              {s.state === "done" && <Check aria-hidden className="size-3.5 flex-none text-success" strokeWidth={2.5} />}
              {s.state === "current" && <Clock aria-hidden className="size-3.5 flex-none text-primary" strokeWidth={2.2} />}
              {s.state === "stopped" && <X aria-hidden className="size-3.5 flex-none text-danger" strokeWidth={2.5} />}
              <span className="truncate">{s.label}</span>
              <span className="sr-only">{s.state === "done" ? " (done)" : s.state === "current" ? " (now)" : s.state === "stopped" ? " (stopped here)" : ""}</span>
            </span>
            {s.note && <span className="text-xs leading-4 text-text-3 max-sm:hidden">{s.note}</span>}
          </li>
        ))}
      </ol>
      <p aria-hidden className={cn("m-0 mt-2.5 text-[14px] font-semibold sm:hidden", now?.state === "stopped" ? "text-danger-ink" : "text-text")}>
        {caption}
      </p>
    </section>
  );
}

/** The same journey, small: one thin bar per step, for list rows. The words
 *  beside it say where it is, so the bars are hidden from screen readers. */
export function JourneyStrip({ steps, className }: { steps: JourneyStep[]; className?: string }) {
  return (
    <span aria-hidden className={cn("flex gap-0.5", className)}>
      {steps.map((st) => (
        <span key={st.key} className={cn("h-1 flex-1 rounded-full", st.state === "done" ? "bg-success" : st.state === "current" ? "bg-primary" : st.state === "stopped" ? "bg-danger" : "bg-border")} />
      ))}
    </span>
  );
}
