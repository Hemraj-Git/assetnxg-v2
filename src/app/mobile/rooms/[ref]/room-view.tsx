"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ChevronRight, DoorOpen, LogIn, LogOut, MapPin, MessageSquareWarning, UserCheck } from "lucide-react";
import { ButtonLink, Button, Card, CardTitle, ConfirmSheet, FilterChips, IdText, Pill, RoomPill, ScreenHeader, Toast } from "@/components/field";
import { CHECK_IN_PURPOSES } from "@/lib/field-scan";
import { floorText } from "@/lib/field-jobs";
import { FormProvider, useWatch } from "react-hook-form";
import { PhoneText } from "@/components/form/phone-fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { checkInSchema, type CheckInValues } from "@/lib/schemas/field";
import { checkIn, checkOutOf } from "../actions";
import type { FieldRoom } from "../../places";

export function RoomView({ room, since, lastUse, elsewhere }: { room: FieldRoom; since: string | null; lastUse: string | null; elsewhere: { id: string; name: string } | null }) {
  // The visit's purpose (src/lib/schemas/field.ts; checkIn checks again).
  const form = useZodForm<CheckInValues>(checkInSchema, { choice: "", details: "" });
  const choice = useWatch({ control: form.control, name: "choice" });
  const choiceError = form.formState.errors.choice?.message;
  const [busy, start] = useTransition();
  const [confirmOut, setConfirmOut] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: "success" | "error" } | null>(null);
  const here = Boolean(room.mine);
  const occupied = room.occupants.length > 0;

  const run = (task: () => Promise<{ error: string | null; success: string | null }>) =>
    start(async () => {
      const r = await task();
      setConfirmOut(false);
      if (r.error) {
        form.setError("details", { message: r.error });
        setToast({ text: r.error, tone: "error" });
      } else {
        form.reset({ choice: "", details: "" });
        setToast({ text: r.success ?? "Done.", tone: "success" });
      }
    });

  return (
    <>
      <ScreenHeader kicker="Scanned room" title={`${room.name} (${room.code})`} backHref="/mobile/scan" />
      <main className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-4 [&>*]:shrink-0">
        <Card>
          <div className="flex items-start gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary-weak">
              <DoorOpen className="h-6 w-6 text-primary" strokeWidth={2} aria-hidden />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
              <span className="text-[19px] leading-tight font-bold">{room.name}</span>
              <IdText className="text-sm">{room.code}</IdText>
            </div>
            {here ? (
              <Pill tone="warning" icon={UserCheck}>
                In use · you
              </Pill>
            ) : (
              <RoomPill value={room.status === "under_maintenance" ? "under_maintenance" : occupied ? "occupied" : "available"} />
            )}
          </div>
          <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3">
            {[
              ["Building", room.building],
              ["Floor", floorText(room.floor)],
              ["Type", room.type],
              ["Size", room.area ? `${room.area} sq ft` : null],
            ].map(([k, v]) => (
              <div key={k} className="flex flex-col gap-0.5">
                <dt className="text-sm text-text-2">{k}</dt>
                <dd className="m-0 text-base font-medium">{v || "—"}</dd>
              </div>
            ))}
          </dl>
          {occupied && !here ? (
            <p className="m-0 text-[15px] text-text-2">In use by {room.occupants.join(", ")}</p>
          ) : lastUse ? (
            <p className="m-0 text-[15px] text-text-2">Last used by {lastUse}</p>
          ) : null}
        </Card>

        {here ? (
          <Card className="border-success-tint">
            <CardTitle icon={UserCheck}>You&apos;re checked in</CardTitle>
            <p className="m-0 text-[15px] text-text-2">
              Since {since}
              {room.mine?.purpose ? ` · Purpose: ${room.mine.purpose}` : ""}
            </p>
            <Button variant="secondary" icon={LogOut} loading={busy} onClick={() => setConfirmOut(true)}>
              Check out
            </Button>
          </Card>
        ) : elsewhere ? (
          <Card>
            <CardTitle icon={MapPin}>You&apos;re checked in somewhere else</CardTitle>
            <p className="m-0 text-[15px] text-text-2">Check out of {elsewhere.name} first, then check in here.</p>
            <Button variant="secondary" icon={LogOut} loading={busy} onClick={() => run(() => checkOutOf(elsewhere.id))}>
              Check out of {elsewhere.name}
            </Button>
          </Card>
        ) : (
          <Card className="gap-3">
            <CardTitle icon={LogIn}>Check in</CardTitle>
            <div className="flex flex-col gap-1.5">
              <span className="text-[15px] font-semibold">
                Purpose of visit <span className="text-danger" aria-hidden>*</span>
              </span>
              <FilterChips
                label="Purpose of visit"
                value={choice}
                onChange={(v) => {
                  form.setValue("choice", v, { shouldDirty: true });
                  form.clearErrors();
                }}
                chips={CHECK_IN_PURPOSES.map((p) => ({ value: p, label: p }))}
                className="mx-0 flex-wrap px-0"
              />
              {choiceError ? <p className="m-0 text-[15px] font-medium text-danger">{choiceError}</p> : null}
            </div>
            <FormProvider {...form}>
              <PhoneText
                name="details"
                label={choice === "Other" ? "What is the visit for?" : "Details (optional)"}
                required={choice === "Other"}
                maxLength={160}
                placeholder="e.g. 2nd-year galley practical"
              />
            </FormProvider>
            <Button icon={LogIn} loading={busy} onClick={() => void form.handleSubmit((v) => run(() => checkIn(room.id, v.choice, v.details)))()}>
              Confirm check-in
            </Button>
          </Card>
        )}

        <Card className="gap-2">
          <CardTitle icon={MessageSquareWarning}>Something wrong in this room?</CardTitle>
          <ButtonLink href={`/mobile/requests/new?room=${room.id}`} variant="secondary" size="md">
            Report a problem here
          </ButtonLink>
        </Card>

        {room.assets.length ? (
          <Card className="gap-0 py-2">
            <CardTitle as="h3" aside={<span className="text-sm text-text-2">{room.assets.length}</span>}>
              Equipment here
            </CardTitle>
            <ul className="m-0 mt-1 flex list-none flex-col p-0">
              {room.assets.slice(0, 30).map((a) => (
                <li key={a.id} className="border-b border-border last:border-b-0">
                  <Link href={`/mobile/assets/${a.id}`} className="flex min-h-14 w-full items-center gap-2 py-2 text-left text-text no-underline">
                    <span className="flex-1 text-base">
                      {a.name} <IdText>{a.code}</IdText>
                    </span>
                    <ChevronRight className="h-5 w-5 text-text-2" strokeWidth={2} aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </main>

      {toast ? (
        <div className="pointer-events-none absolute inset-x-3 bottom-[calc(24px+env(safe-area-inset-bottom))] z-40">
          <div className="pointer-events-auto">
            <Toast tone={toast.tone} onDismiss={() => setToast(null)}>
              {toast.text}
            </Toast>
          </div>
        </div>
      ) : null}
      {confirmOut ? (
        <ConfirmSheet
          title={`Check out of ${room.name}?`}
          body="The room shows as free again once everyone has checked out."
          icon={LogOut}
          confirmLabel="Check out"
          busy={busy}
          onConfirm={() => run(() => checkOutOf(room.id))}
          onCancel={() => setConfirmOut(false)}
        />
      ) : null}
    </>
  );
}
