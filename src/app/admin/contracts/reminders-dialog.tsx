"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormMessage, TextField } from "@/components/ui/field";
import { reminderDaysText } from "@/lib/contracts";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { saveReminderDays } from "./actions";

/** When reminders go out (Warranty & AMC module): days before the end. */
export function RemindersDialog({ days, onClose, onDone }: { days: number[]; onClose: () => void; onDone: (message: string) => void }) {
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const result = await saveReminderDays(prev, fd);
    if (result.success) onDone(result.success);
    return result;
  }, initialActionState);

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <form action={action} noValidate className="contents">
          <DialogHeader>
            <DialogTitle className="text-card-title">Reminders</DialogTitle>
            <DialogDescription>
              At 08:00, Admins and the people the covered assets are assigned to are told when a warranty or AMC is about to end. Now: {reminderDaysText(days).toLowerCase()}.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
            <TextField
              label="Days before the end"
              name="days"
              defaultValue={days.join(", ")}
              inputMode="numeric"
              autoComplete="off"
              help="Separate with commas. 0 means on the day it ends. Up to 8."
            />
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
      </DialogContent>
    </Dialog>
  );
}
