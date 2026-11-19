"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, CalendarCheck, CalendarDays, ChevronLeft, ChevronRight, CircleCheck, Clock, Eye, Plus, Trash2 } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { TableMessage } from "@/components/data-table/table-message";
import { Button } from "@/components/ui/button";
import {
  DetailDrawer,
  DrawerBody,
  DrawerFacts,
  DrawerFooter,
  DrawerHeader,
  DrawerSection,
} from "@/components/ui/detail-drawer";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { FormMessage, inputClass } from "@/components/ui/field";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import { addDays, formatDate, formatTime, parseDisplayDate } from "@/lib/dates";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { GRID_SLOTS, RESERVATION_STATUS_LABEL, shownStatus, slotLabel, slotStarted, slotsText, type ReservationStatus } from "@/lib/reservations";
import { formatCount, type TableParams } from "@/lib/table-params";
import { cn } from "cn";
import { bookingSlots } from "./actions";
import { BookDialog, CancelBookingDialog, DeleteBookingDialog } from "./booking-dialogs";
import type { BookableRoom, Department, ReservationRow } from "./data";
import { LIST_VIEWS, LIST_VIEW_LABEL, RESERVATIONS_TABLE, type ListView } from "./reservations-table";

const STATUS_LOOK: Record<ReservationStatus, { tone: ChipTone; icon: typeof Clock }> = {
  confirmed: { tone: "info", icon: CalendarCheck },
  completed: { tone: "success", icon: CircleCheck },
  cancelled: { tone: "neutral", icon: Ban },
};

function BookingChip({ status }: { status: ReservationStatus }) {
  return (
    <StatusChip tone={STATUS_LOOK[status].tone} icon={STATUS_LOOK[status].icon}>
      {RESERVATION_STATUS_LABEL[status]}
    </StatusChip>
  );
}

type Dialog =
  | { mode: "book"; initial: { roomId?: string; date?: string; hour?: number } }
  | { mode: "cancel" | "delete"; booking: ReservationRow };

type Slot = { id: string; code: string; booked_on: string; slot_hour: number; status: ReservationStatus };

export function ReservationsView({
  mode,
  day,
  dayBookings = [],
  rooms,
  departments,
  today,
  hourNow,
  list,
  openId: initialOpen,
  create = false,
}: {
  mode: "day" | "list";
  day: string;
  dayBookings?: ReservationRow[];
  rooms: BookableRoom[];
  departments: Department[];
  today: string;
  hourNow: number;
  list?: { rows: ReservationRow[]; total: number; params: TableParams; view: ListView; counts: Record<ListView, number> };
  openId: string | null;
  /** ?create=1 (header Create menu): open the create dialog. */
  create?: boolean;
}) {
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(initialOpen);
  const [dialog, setDialog] = useState<Dialog | null>(create && rooms.some((r) => r.reservable) ? { mode: "book", initial: { date: day } } : null);
  const [notice, setNotice] = useState<ActionState>(initialActionState);
  const [slots, setSlots] = useState<{ groupId: string; items: Slot[] } | null>(null);
  const [jump, setJump] = useState(formatDate(day));
  const [, startTransition] = useTransition();

  const rows = mode === "day" ? dayBookings : (list?.rows ?? []);
  const index = rows.findIndex((r) => r.id === openId);
  const open = index >= 0 ? rows[index] : null;
  const groupItems = open && slots?.groupId === open.groupId ? slots.items : null;

  useEffect(() => {
    if (!open) return;
    let live = true;
    bookingSlots(open.groupId).then((items) => live && setSlots({ groupId: open.groupId, items: items as Slot[] }));
    return () => {
      live = false;
    };
  }, [open]);

  const done = (message: string) => {
    setDialog(null);
    setNotice({ error: null, success: message });
  };
  function go(params: Record<string, string | null>) {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(params)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    next.delete("open");
    const qs = next.toString();
    startTransition(() => router.replace(`${window.location.pathname}${qs ? `?${qs}` : ""}`, { scroll: false }));
  }
  const setDay = (d: string) => go({ date: d === today ? null : d });

  const bookable = rooms.filter((r) => r.reservable);
  const book = (initial: { roomId?: string; date?: string; hour?: number } = {}) => setDialog({ mode: "book", initial });
  const shown = (r: ReservationRow) => shownStatus(r, today, hourNow);
  const groupCount = groupItems?.length ?? 1;

  return (
    <>
      {(notice.error || notice.success) && <FormMessage tone={notice.error ? "error" : "success"}>{notice.error ?? notice.success}</FormMessage>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Reservations view" className="flex gap-1 rounded-md border border-border bg-surface p-0.5">
          {(["day", "list"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-current={mode === m ? "page" : undefined}
              onClick={() => go({ mode: m === "day" ? null : "list", view: null, page: null })}
              className={cn("rounded-sm px-3 py-1.5 text-[13px] font-medium", mode === m ? "bg-primary-weak text-primary-strong" : "text-text-2 hover:text-text")}
            >
              {m === "day" ? "Day grid" : "List"}
            </button>
          ))}
        </nav>
        {bookable.length > 0 && (
          <Button onClick={() => book(mode === "day" ? { date: day } : {})}>
            <Plus aria-hidden /> Book a room
          </Button>
        )}
      </div>

      {mode === "day" ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))}>
              <ChevronLeft aria-hidden />
            </Button>
            <Button variant={day === today ? "default" : "secondary"} size="sm" onClick={() => setDay(today)}>
              Today
            </Button>
            <Button variant="secondary" size="sm" aria-label="Next day" onClick={() => setDay(addDays(day, 1))}>
              <ChevronRight aria-hidden />
            </Button>
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const iso = parseDisplayDate(jump);
                if (iso) setDay(iso);
              }}
            >
              <label htmlFor="grid-date" className="sr-only">
                Go to date
              </label>
              <input id="grid-date" value={jump} onChange={(e) => setJump(e.target.value)} inputMode="numeric" placeholder="DD-MM-YYYY" className={cn(inputClass, "h-8 w-32")} />
              <Button type="submit" variant="ghost" size="sm">
                Go
              </Button>
            </form>
            <span className="text-small text-text-3">
              {new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`))}
            </span>
          </div>

          {bookable.length === 0 ? (
            <TableMessage icon={CalendarDays}>No room can be booked yet. Turn on “Can be booked” for rooms in Locations → Rooms.</TableMessage>
          ) : (
            <DayGrid
              rooms={bookable}
              bookings={dayBookings.filter((r) => r.status !== "cancelled")}
              day={day}
              today={today}
              hourNow={hourNow}
              onOpen={(id) => setOpenId(id)}
              onBook={(roomId, hour) => book({ roomId, date: day, hour })}
            />
          )}
          {dayBookings.some((r) => r.status === "cancelled") && (
            <p className="text-small text-text-3">
              {formatCount(dayBookings.filter((r) => r.status === "cancelled").length)} cancelled on this day; see them in the List.
            </p>
          )}
        </>
      ) : (
        list && (
          <>
            <nav aria-label="Bookings" className="flex gap-1 overflow-x-auto border-b border-border">
              {LIST_VIEWS.map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-current={list.view === v ? "page" : undefined}
                  onClick={() => go({ view: v === "upcoming" ? null : v, page: null })}
                  className={cn(
                    "-mb-px flex flex-none items-center gap-1.5 border-b-2 px-3 py-2 text-[13.5px] font-medium",
                    list.view === v ? "border-primary text-text" : "border-transparent text-text-2 hover:border-border-strong hover:text-text",
                  )}
                >
                  {LIST_VIEW_LABEL[v]}
                  <span className="text-xs text-text-3 tabular-nums">{formatCount(list.counts[v])}</span>
                </button>
              ))}
            </nav>
            <BookingsTable
              list={list}
              today={today}
              hourNow={hourNow}
              openId={openId}
              setOpenId={setOpenId}
              setDialog={setDialog}
              onBook={bookable.length > 0 ? () => book() : undefined}
            />
          </>
        )
      )}

      <DetailDrawer open={open !== null} onOpenChange={(o) => !o && setOpenId(null)} width={480}>
        {open && (
          <>
            <DrawerHeader
              id={open.code}
              title={open.purpose}
              chips={<BookingChip status={shown(open)} />}
              actions={
                <>
                  {open.status === "confirmed" && shown(open) === "confirmed" && (
                    <Button variant="secondary" onClick={() => setDialog({ mode: "cancel", booking: open })}>
                      <Ban aria-hidden /> Cancel booking
                    </Button>
                  )}
                  <Button variant="ghost" onClick={() => setDialog({ mode: "delete", booking: open })}>
                    <Trash2 aria-hidden /> Delete
                  </Button>
                </>
              }
            />
            <DrawerBody>
              <DrawerSection title="Booking">
                <DrawerFacts
                  items={[
                    { label: "Room", value: <Link href={`/admin/locations/rooms/${open.roomCode}`}>{open.roomName}</Link> },
                    { label: "Where", value: open.place || "—" },
                    { label: "When", value: `${formatDate(open.bookedOn)} · ${slotLabel(open.slotHour)}` },
                    { label: "Booked for", value: open.bookedFor ?? "—" },
                    { label: "Department", value: open.departmentName ?? "—" },
                    { label: "Booked by", value: `${open.bookedByName ?? "—"} on ${formatDate(open.createdAt)} ${formatTime(open.createdAt)}` },
                    ...(open.status === "cancelled"
                      ? [{ label: "Cancelled", value: `${open.cancelReason ?? ""}${open.cancelledByName ? ` (${open.cancelledByName})` : ""}` }]
                      : []),
                  ]}
                />
              </DrawerSection>
              {groupItems && groupItems.length > 1 && (
                <DrawerSection title={`Part of one booking: ${groupItems.length} slots`}>
                  <ul className="flex flex-col">
                    {Object.entries(
                      groupItems.reduce<Record<string, Slot[]>>((acc, s) => {
                        (acc[s.booked_on] ??= []).push(s);
                        return acc;
                      }, {}),
                    ).map(([d, items]) => (
                      <li key={d} className="flex items-center justify-between gap-3 border-b border-border py-1.5 text-cell last:border-b-0">
                        <span className="tabular-nums">{formatDate(d)}</span>
                        <span className="text-text-2 tabular-nums">
                          {slotsText(items.filter((s) => s.status !== "cancelled").map((s) => s.slot_hour)) || "Cancelled"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </DrawerSection>
              )}
            </DrawerBody>
            <DrawerFooter
              position={`${index + 1} of ${rows.length} ${mode === "day" ? "on this day" : "on this page"}`}
              onPrevious={index > 0 ? () => setOpenId(rows[index - 1].id) : undefined}
              onNext={index < rows.length - 1 ? () => setOpenId(rows[index + 1].id) : undefined}
            />
          </>
        )}
      </DetailDrawer>

      {dialog?.mode === "book" && (
        <BookDialog rooms={rooms} departments={departments} today={today} hourNow={hourNow} initial={dialog.initial} onClose={() => setDialog(null)} onDone={done} />
      )}
      {dialog?.mode === "cancel" && (
        <CancelBookingDialog key={dialog.booking.id} booking={dialog.booking} groupSize={groupCount} onClose={() => setDialog(null)} onDone={done} />
      )}
      {dialog?.mode === "delete" && (
        <DeleteBookingDialog key={dialog.booking.id} booking={dialog.booking} groupSize={groupCount} onClose={() => setDialog(null)} onDone={done} />
      )}
    </>
  );
}

/** Rooms × hours for one day. A booked hour opens the booking; a free hour
 *  still to come books it. */
function DayGrid({
  rooms,
  bookings,
  day,
  today,
  hourNow,
  onOpen,
  onBook,
}: {
  rooms: BookableRoom[];
  bookings: ReservationRow[];
  day: string;
  today: string;
  hourNow: number;
  onOpen: (id: string) => void;
  onBook: (roomId: string, hour: number) => void;
}) {
  const at = new Map(bookings.map((b) => [`${b.roomId}:${b.slotHour}`, b]));
  const isToday = day === today;
  return (
    <div className="overflow-x-auto rounded-md border border-border bg-surface">
      <table className="w-full border-collapse text-[12.5px]">
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 z-10 min-w-40 border-b border-border bg-surface px-3 py-2 text-left text-xs font-medium text-text-3">
              Room
            </th>
            {GRID_SLOTS.map((h) => (
              <th
                key={h}
                scope="col"
                className={cn(
                  "min-w-[76px] border-b border-l border-border px-1.5 py-2 text-left text-xs font-medium tabular-nums",
                  isToday && h === hourNow ? "bg-primary-weak text-primary-strong" : "text-text-3",
                )}
              >
                {String(h).padStart(2, "0")}:00
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rooms.map((r) => (
            <tr key={r.id} className="border-b border-border last:border-b-0">
              <th scope="row" className="sticky left-0 z-10 bg-surface px-3 py-1.5 text-left font-normal">
                <span className="flex flex-col">
                  <span className="max-w-48 truncate font-medium">{r.name}</span>
                  <span className="max-w-48 truncate text-xs text-text-3">{r.place}</span>
                </span>
              </th>
              {GRID_SLOTS.map((h) => {
                const b = at.get(`${r.id}:${h}`);
                const past = slotStarted(day, h, today, hourNow);
                if (b) {
                  return (
                    <td key={h} className="border-l border-border p-0.5">
                      <button
                        type="button"
                        onClick={() => onOpen(b.id)}
                        title={`${b.purpose} · ${slotLabel(h)}`}
                        className={cn(
                          "flex h-10 w-full flex-col justify-center rounded-sm px-1.5 text-left",
                          past ? "bg-sunken text-text-2" : "bg-primary-weak text-primary-strong hover:bg-primary-weak/70",
                        )}
                      >
                        <span className="truncate font-medium">{b.purpose}</span>
                        {b.bookedFor && <span className="truncate text-[11px] opacity-80">{b.bookedFor}</span>}
                      </button>
                    </td>
                  );
                }
                return (
                  <td key={h} className={cn("border-l border-border p-0.5", past && "bg-sunken/50")}>
                    {!past && (
                      <button
                        type="button"
                        aria-label={`Book ${r.name} at ${slotLabel(h)}`}
                        onClick={() => onBook(r.id, h)}
                        className="group flex h-10 w-full items-center justify-center rounded-sm hover:bg-sunken"
                      >
                        <Plus aria-hidden className="size-3.5 text-text-3 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
                      </button>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BookingsTable({
  list,
  today,
  hourNow,
  openId,
  setOpenId,
  setDialog,
  onBook,
}: {
  list: { rows: ReservationRow[]; total: number; params: TableParams; view: ListView; counts: Record<ListView, number> };
  today: string;
  hourNow: number;
  openId: string | null;
  setOpenId: (fn: (cur: string | null) => string | null) => void;
  setDialog: (d: Dialog) => void;
  onBook?: () => void;
}) {
  const columns: ColumnDef<ReservationRow, unknown>[] = [
    { id: "code", header: "Number", meta: { priority: 0, sticky: true }, cell: ({ row }) => <span className="id">{row.original.code}</span> },
    {
      id: "when",
      header: "When",
      meta: { priority: 0 },
      cell: ({ row }) => (
        <span className="flex flex-col tabular-nums">
          <span>{formatDate(row.original.bookedOn)}</span>
          <span className="text-small text-text-3">{slotLabel(row.original.slotHour)}</span>
        </span>
      ),
    },
    {
      id: "room",
      header: "Room",
      meta: { priority: 0 },
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="max-w-[200px] truncate">{row.original.roomName}</span>
          <span className="max-w-[200px] truncate text-small text-text-3">{row.original.place}</span>
        </span>
      ),
    },
    {
      id: "purpose",
      header: "Purpose",
      meta: { priority: 1 },
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="max-w-[260px] truncate">{row.original.purpose}</span>
          {(row.original.bookedFor || row.original.departmentName) && (
            <span className="max-w-[260px] truncate text-small text-text-3">{[row.original.bookedFor, row.original.departmentName].filter(Boolean).join(" · ")}</span>
          )}
        </span>
      ),
    },
    { id: "status", header: "Status", meta: { priority: 0 }, cell: ({ row }) => <BookingChip status={shownStatus(row.original, today, hourNow)} /> },
  ];
  return (
    <DataTable
      id="reservations"
      noun={{ one: "booking", many: "bookings" }}
      columns={columns}
      rows={list.rows}
      total={list.total}
      getRowId={(r) => r.id}
      params={list.params}
      defaults={RESERVATIONS_TABLE}
      searchPlaceholder="Search number, room, purpose, booked for or department"
      openRowId={openId}
      onOpenRow={(r) => setOpenId((cur) => (cur === r.id ? null : r.id))}
      empty={
        list.counts.all === 0 ? (
          <TableMessage
            icon={CalendarDays}
            actions={
              onBook ? (
                <Button onClick={onBook}>
                  <Plus aria-hidden /> Book a room
                </Button>
              ) : undefined
            }
          >
            No bookings in the last 90 days or ahead.
          </TableMessage>
        ) : undefined
      }
      rowMenu={(r) => (
        <>
          <DropdownMenuItem onSelect={() => setOpenId(() => r.id)}>
            <Eye aria-hidden /> Open details
          </DropdownMenuItem>
          {shownStatus(r, today, hourNow) === "confirmed" && (
            <DropdownMenuItem onSelect={() => setDialog({ mode: "cancel", booking: r })}>
              <Ban aria-hidden /> Cancel booking…
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setDialog({ mode: "delete", booking: r })}>
            <Trash2 aria-hidden /> Delete…
          </DropdownMenuItem>
        </>
      )}
      renderCard={(r) => (
        <span className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-1">
          <span className="id text-text-3">{r.code}</span>
          <BookingChip status={shownStatus(r, today, hourNow)} />
          <span className="col-span-2 truncate text-sm font-medium">{r.purpose}</span>
          <span className="col-span-2 text-small text-text-2">
            {r.roomName} · {formatDate(r.bookedOn)} · {slotLabel(r.slotHour)}
          </span>
        </span>
      )}
    />
  );
}
