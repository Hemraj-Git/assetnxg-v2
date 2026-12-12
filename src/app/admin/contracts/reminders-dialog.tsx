"use client";

import { useTransition } from "react";
import { FormProvider } from "react-hook-form";
import { FormRootError, FormText } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { reminderDaysText } from "@/lib/contracts";
import { reminderDaysSchema, type ReminderDaysValues } from "@/lib/schemas/contract";
import { saveReminderDays } from "./actions";

/** When reminders go out (Warranty & AMC module): days before the end. */
export function RemindersDialog({ days, onClose, onDone }: { days: number[]; onClose: () => void; onDone: (message: string) => void }) {
  const form = useZodForm<ReminderDaysValues>(reminderDaysSchema, { days: days.join(", ") });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await saveReminderDays(v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result.success ?? "Saved.");
    }),
  );

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">Reminders</DialogTitle>
              <DialogDescription>
                At 08:00, Admins and the people the covered assets are assigned to are told when a warranty or AMC is about to end. Now: {reminderDaysText(days).toLowerCase()}.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <FormRootError />
              <FormText label="Days before the end" name="days" inputMode="numeric" autoComplete="off" help="Separate with commas. 0 means on the day it ends. Up to 8." />
              <p className="text-small text-text-2">Each reminder goes out once. A contract that is renewed or marked not renewing gets no more.</p>
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={onClose} disabled={pending}>
                Cancel
              </Button>
              <Button type="submit" loading={pending}>
                Save reminders
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
