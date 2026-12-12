"use client";

import { useMemo, useState, useTransition } from "react";
import { FormProvider, useWatch } from "react-hook-form";
import { FormDate, FormSelect, useFieldError } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { startScheduleSchema, type StartScheduleValues } from "@/lib/schemas/work";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormMessage } from "@/components/ui/field";
import { formatDate, parseDisplayDate } from "@/lib/dates";
import { latestFirstDue } from "@/lib/schedules";
import { formatCount } from "@/lib/table-params";
import { REPEAT_LABEL } from "@/lib/templates";
import { cn } from "cn";
import { startSchedules, type StartResult } from "./schedule-actions";
import type { NotScheduled } from "./schedule-data";

type When = "today" | "suggested" | "pick";

/** Canvas "Not scheduled" panel: choose the checklist, tick assets, start
 *  from today or a picked date, read the warning, see "N scheduled, M
 *  skipped" with reasons. With one asset (its page), the suggested date
 *  comes from its installation or last service. */
export function StartScheduleDialog({
  groups,
  initialTemplateId,
  today,
  onClose,
}: {
  groups: NotScheduled[];
  initialTemplateId?: string;
  today: string;
  onClose: () => void;
}) {
  const startId = initialTemplateId ?? groups[0]?.templateId ?? "";
  const startGroup = groups.find((g) => g.templateId === startId);
  const form = useZodForm<StartScheduleValues>(startScheduleSchema(today), {
    templateId: startId,
    assetIds: startGroup?.assets.map((a) => a.id) ?? [],
    when: startGroup?.assets.length === 1 && startGroup.assets[0].suggested !== today ? "suggested" : "today",
    picked: formatDate(today),
  });
  const templateId = useWatch({ control: form.control, name: "templateId" });
  const assetIds = useWatch({ control: form.control, name: "assetIds" });
  const when = useWatch({ control: form.control, name: "when" }) as When;
  const ticked = new Set(assetIds);
  const setTicked = (next: Set<string>) => form.setValue("assetIds", [...next], { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
  const assetsError = useFieldError("assetIds", form.control);
  const group = groups.find((g) => g.templateId === templateId);
  const single = group?.assets.length === 1;
  const [result, setResult] = useState<StartResult | null>(null);
  const [pending, start] = useTransition();
  const skipped = useMemo(() => result?.lines.filter((l) => l.result !== "Scheduled") ?? [], [result]);
  const submit = form.handleSubmit((v) => {
    const g = groups.find((x) => x.templateId === v.templateId);
    if (!g) return;
    const iso = v.when === "today" ? today : v.when === "suggested" && g.assets.length === 1 ? g.assets[0].suggested : parseDisplayDate(v.picked.trim());
    if (!iso) return;
    start(async () => {
      setResult(await startSchedules(g.templateId, v.assetIds, formatDate(iso)));
    });
  });

  function chooseTemplate(id: string) {
    form.setValue("assetIds", groups.find((g) => g.templateId === id)?.assets.map((a) => a.id) ?? []);
    setResult(null);
  }

  if (!group) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <FormProvider {...form}>
        <DialogHeader>
          <DialogTitle className="text-card-title">{single ? `Start schedule · ${group.assets[0].code}` : "Start PM schedules"}</DialogTitle>
          <DialogDescription>
            Each asset gets its first job now; the next one is made each time a job is completed.
          </DialogDescription>
        </DialogHeader>

        {result?.success ? (
          <div className="flex flex-col gap-3">
            <FormMessage tone="success">{result.success}</FormMessage>
            {skipped.length > 0 && (
              <ul className="flex max-h-56 flex-col overflow-y-auto rounded-sm border border-border">
                {skipped.map((l) => (
                  <li key={l.code} className="flex gap-3 border-b border-border px-3 py-2 text-cell last:border-b-0">
                    <span className="id w-20 flex-none">{l.code}</span>
                    <span className="text-text-2">{l.result}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {groups.length > 1 && (
              <FormSelect
                label="Checklist"
                name="templateId"
                onChange={(e) => chooseTemplate(e.target.value)}
                options={groups.map((g) => ({
                  value: g.templateId,
                  label: `${g.title} · ${REPEAT_LABEL[g.repeats]} · ${g.assets.length} not scheduled`,
                }))}
              />
            )}
            {groups.length === 1 && (
              <p className="text-cell">
                <span className="font-medium">{group.title}</span> <span className="text-text-3">· {REPEAT_LABEL[group.repeats]}</span>
              </p>
            )}

            {!single && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-[13px] leading-[18px] font-medium">
                  Assets <span className="font-normal text-text-3">· {formatCount(ticked.size)} of {formatCount(group.assets.length)} ticked</span>
                </legend>
                <div className="flex gap-2 text-small">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setTicked(new Set(group.assets.map((a) => a.id)))}>
                    Tick all
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setTicked(new Set())}>
                    Clear
                  </Button>
                </div>
                {assetsError && <p className="text-xs font-medium text-danger">{assetsError}</p>}
                <ul className="max-h-56 overflow-y-auto rounded-sm border border-border">
                  {group.assets.map((a) => (
                    <li key={a.id} className="border-b border-border last:border-b-0">
                      <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-sunken has-checked:bg-primary-weak">
                        <input
                          type="checkbox"
                          checked={ticked.has(a.id)}
                          onChange={() => {
                            const next = new Set(ticked);
                            if (next.has(a.id)) next.delete(a.id);
                            else next.add(a.id);
                            setTicked(next);
                          }}
                          className="size-4 flex-none accent-(--color-primary)"
                        />
                        <span className="id w-20 flex-none text-text-2">{a.code}</span>
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-cell font-medium">{a.name}</span>
                          <span className="truncate text-small text-text-3">{a.place}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            )}

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-[13px] leading-[18px] font-medium">First job due</legend>
              <div className="flex flex-wrap gap-2">
                {(single ? (["suggested", "today", "pick"] as const) : (["today", "pick"] as const)).map((w) => (
                  <label
                    key={w}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-sm border border-border px-3 py-2 text-[13.5px] hover:bg-sunken",
                      when === w && "border-primary bg-primary-weak",
                    )}
                  >
                    <input type="radio" value={w} className="accent-(--color-primary)" {...form.register("when")} />
                    {w === "today" ? "Today" : w === "pick" ? "Pick a date" : `Suggested: ${formatDate(group.assets[0].suggested)}`}
                  </label>
                ))}
              </div>
              {when === "pick" && (
                <FormDate label="Date" name="picked" help={`From today to ${formatDate(latestFirstDue(today))}.`} className="sm:max-w-56" />
              )}
              {single && when === "suggested" && (
                <p className="text-small text-text-3">From its last service or installation date, so it doesn&apos;t start overdue.</p>
              )}
            </fieldset>

            <p className="flex gap-2 rounded-sm border border-warning/40 bg-warning-tint px-3 py-2 text-small text-warning-ink">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 flex-none" />
              The first date can&apos;t be changed later. Check it before you start.
            </p>
            {result?.error && <FormMessage tone="error">{result.error}</FormMessage>}
          </div>
        )}

        <DialogFooter>
          {result?.success ? (
            <Button type="button" onClick={onClose}>
              Done
            </Button>
          ) : (
            <>
              <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
                Later
              </Button>
              <Button type="button" loading={pending} disabled={ticked.size === 0} onClick={() => void submit()}>
                Start {single ? "schedule" : `${formatCount(ticked.size)} ${ticked.size === 1 ? "schedule" : "schedules"}`}
              </Button>
            </>
          )}
        </DialogFooter>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
