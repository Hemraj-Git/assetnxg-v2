"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormMessage, SelectField, TextField } from "@/components/ui/field";
import { formatDate, parseDisplayDate } from "@/lib/dates";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { GRID_SLOTS, WEEKDAYS, expandDates, slotLabel, slotStarted, slotStart } from "@/lib/reservations";
import { cn } from "cn";
import { bookRoom, cancelBooking, deleteBooking } from "./actions";
import type { BookableRoom, Department, ReservationRow } from "./data";

type Done = (message: string) => void;

/** Book one room for one or many dates and hours: all or none. */
export function BookDialog({
  rooms,
  departments,
  today,
  hourNow,
  initial,
  onClose,
  onDone,
}: {
  rooms: BookableRoom[];
  departments: Department[];
  today: string;
  hourNow: number;
  initial: { roomId?: string; date?: string; hour?: number };
  onClose: () => void;
  onDone: Done;
}) {
  const bookable = rooms.filter((r) => r.reservable);
  const [roomId, setRoomId] = useState(initial.roomId ?? "");
  const [from, setFrom] = useState(formatDate(initial.date ?? today));
  const [to, setTo] = useState("");
  const [weekdays, setWeekdays] = useState<Set<number>>(new Set());
  const [slots, setSlots] = useState<Set<number>>(new Set(initial.hour !== undefined ? [initial.hour] : []));
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const result = await bookRoom(prev, fd);
    if (result.success) onDone(result.success);
    return result;
  }, initialActionState);

  const fromIso = parseDisplayDate(from);
  const toIso = to ? parseDisplayDate(to) : null;
  const range = Boolean(toIso && fromIso && toIso !== fromIso);
  const dates = useMemo(() => (fromIso ? expandDates(fromIso, toIso, weekdays) : null), [fromIso, toIso, weekdays]);
  const count = dates && !("error" in dates) ? dates.length * slots.size : 0;
  const room = rooms.find((r) => r.id === roomId);
  const toggle = (set: Set<number>, v: number) => {
    const next = new Set(set);
    if (next.has(v)) next.delete(v);
    else next.add(v);
    return next;
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <form action={action} noValidate className="contents">
          <DialogHeader>
            <DialogTitle className="text-card-title">Book a room</DialogTitle>
            <DialogDescription>One or many dates and hours. If any of them is taken, nothing is booked and you&apos;re told which.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <SelectField
              label="Room"
              name="room_id"
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              help={room?.underMaintenance ? "This room is under maintenance at the moment." : bookable.length === 0 ? "No room can be booked yet. Turn on “Can be booked” for rooms in Locations." : undefined}
              options={[{ value: "", label: "Choose…" }, ...bookable.map((r) => ({ value: r.id, label: `${r.name}${r.place ? ` · ${r.place}` : ""}` }))]}
            />
            <TextField label="Purpose" name="purpose" maxLength={200} placeholder="e.g. Guest lecture, Department meeting" />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Booked for" name="booked_for" optional maxLength={120} placeholder="Person or group" />
              <SelectField
                label="Department"
                name="department_id"
                optional
                defaultValue=""
                options={[{ value: "", label: "None" }, ...departments.map((d) => ({ value: d.id, label: d.name }))]}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Date" name="from" placeholder="DD-MM-YYYY" inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value)} />
              <TextField
                label="Until"
                name="to"
                optional
                placeholder="DD-MM-YYYY"
                inputMode="numeric"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                help="For the same hours on several days."
              />
            </div>
            {range && (
              <fieldset className="flex flex-col gap-1.5">
                <legend className="mb-1.5 text-[13px] leading-[18px] font-medium">
                  On <span className="text-xs font-normal text-text-3">(none ticked = every day)</span>
                </legend>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((w) => (
                    <label key={w.value} className="flex cursor-pointer items-center gap-1.5 rounded-sm border border-border px-2.5 py-1.5 text-[13px] has-checked:border-primary has-checked:bg-primary-weak">
                      <input type="checkbox" name="weekday" value={w.value} checked={weekdays.has(w.value)} onChange={() => setWeekdays((s) => toggle(s, w.value))} className="accent-(--color-primary)" />
                      {w.short}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-[13px] leading-[18px] font-medium">Hours</legend>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                {GRID_SLOTS.map((h) => {
                  const gone = !range && fromIso ? slotStarted(fromIso, h, today, hourNow) : false;
                  return (
                    <label
                      key={h}
                      className={cn(
                        "flex items-center gap-1.5 rounded-sm border border-border px-2 py-1.5 text-[12.5px] tabular-nums has-checked:border-primary has-checked:bg-primary-weak",
                        gone ? "cursor-not-allowed opacity-50" : "cursor-pointer",
                      )}
                    >
                      <input type="checkbox" name="slot" value={h} disabled={gone} checked={slots.has(h) && !gone} onChange={() => setSlots((s) => toggle(s, h))} className="accent-(--color-primary)" />
                      {slotLabel(h)}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <p className="text-small text-text-2" aria-live="polite">
              {dates && "error" in dates
                ? dates.error
                : count > 0
                  ? `${count} ${count === 1 ? "slot" : "slots"} on ${dates?.length ?? 0} ${dates?.length === 1 ? "day" : "days"}${dates && dates.length > 1 ? `, ${formatDate(dates[0])} to ${formatDate(dates[dates.length - 1])}` : ""}.`
                  : "Choose the hours."}
            </p>
            {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} disabled={count === 0 || bookable.length === 0}>
              Book {count > 1 ? `${count} slots` : ""}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CancelBookingDialog({ booking, groupSize, onClose, onDone }: { booking: ReservationRow; groupSize: number; onClose: () => void; onDone: Done }) {
  const [reason, setReason] = useState("");
  const [whole, setWhole] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="text-card-title">Cancel {booking.code}?</DialogTitle>
          <DialogDescription>
            {booking.roomName}, {formatDate(booking.bookedOn)} at {slotStart(booking.slotHour)}. It stays on record with your reason, and the slot is free again.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <TextField label="Why" name="reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          {groupSize > 1 && (
            <label className="flex items-center gap-2 text-[13.5px]">
              <input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} className="accent-(--color-primary)" />
              Cancel every slot of this booking still to come ({groupSize} in all)
            </label>
          )}
          {error && <FormMessage tone="error">{error}</FormMessage>}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
            Keep it
          </Button>
          <Button
            type="button"
            variant="destructive"
            loading={pending}
            disabled={!reason.trim()}
            onClick={() =>
              start(async () => {
                const r = await cancelBooking(booking.id, reason, whole);
                if (r.error) setError(r.error);
                else onDone(r.success ?? "Cancelled.");
              })
            }
          >
            Cancel booking
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteBookingDialog({ booking, groupSize, onClose, onDone }: { booking: ReservationRow; groupSize: number; onClose: () => void; onDone: Done }) {
  const [whole, setWhole] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="text-card-title">Delete {booking.code}?</DialogTitle>
          <DialogDescription>It is removed from the record and can&apos;t be brought back. To keep a record, cancel it instead.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {groupSize > 1 && (
            <label className="flex items-center gap-2 text-[13.5px]">
              <input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} className="accent-(--color-primary)" />
              Delete all {groupSize} slots of this booking
            </label>
          )}
          {error && <FormMessage tone="error">{error}</FormMessage>}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
            Keep it
          </Button>
          <Button
            type="button"
            variant="destructive"
            loading={pending}
            onClick={() =>
              start(async () => {
                const r = await deleteBooking(booking.id, whole);
                if (r.error) setError(r.error);
                else onDone(r.success ?? "Deleted.");
              })
            }
          >
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
