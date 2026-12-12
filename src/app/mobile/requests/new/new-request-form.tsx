"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { FormProvider, useWatch } from "react-hook-form";
import { useFieldError } from "@/components/form/fields";
import { PhoneSelect, PhoneText, PhoneTextArea } from "@/components/form/phone-fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { DoorOpen, Lock, Search, Send, Sparkles, Wrench } from "lucide-react";
import { Button, Card, PhotoCapture, PriorityPill, ScreenHeader, SegmentedControl, StickyActionBar, TextButton, TextField, Toast } from "@/components/field";
import { usePhotoSlots } from "@/components/field/use-photo-slots";
import { PRIORITY_LABEL } from "@/lib/categories";
import { WHOLE_ROOM } from "@/lib/field-requests";
import { fieldRequestSchema, type FieldRequestValues } from "@/lib/schemas/request";
import { StepError } from "../../jobs/[id]/sections";
import { assetPriority, findRooms, raiseFieldRequest, roomEquipment } from "../actions";

type Room = { id: string; name: string; code: string; building: string; assets: { id: string; code: string; name: string }[] };
type Kind = "maintenance" | "housekeeping";
const SLOTS = ["p1", "p2", "p3"] as const;

export function NewRequestForm({ kinds, room: fromScan, asset: scannedAsset, backHref }: { kinds: Kind[]; room: Room | null; asset: { id: string; priority: string | null } | null; backHref: string }) {
  const router = useRouter();
  const [room, setRoom] = useState<Room | null>(fromScan);
  const [roomLocked, setRoomLocked] = useState(Boolean(fromScan));
  const [locked, setLocked] = useState<string | null>(scannedAsset?.priority ?? null);
  const [toast, setToast] = useState<string | null>(null);
  const onInvalid = useCallback((t: string) => setToast(t), [setToast]);
  // One folder for this draft's photos.
  const [draftId] = useState(() => crypto.randomUUID());
  const target = useMemo(() => ({ table: "service_requests" as const, recordId: draftId }), [draftId]);
  const photos = usePhotoSlots(target, {}, onInvalid);
  // The same rules as the desk's form and raiseFieldRequest
  // (src/lib/schemas/request.ts), with what the form knows of the room and photos.
  const known = { roomHasEquipment: (room?.assets.length ?? 0) > 0, uploading: photos.uploading, failed: photos.failed };
  const form = useZodForm<FieldRequestValues>(fieldRequestSchema(() => known), {
    kind: kinds[0],
    roomId: fromScan?.id ?? "",
    assetId: scannedAsset?.id ?? "",
    priority: "medium",
    title: "",
    description: "",
  });
  const kind = useWatch({ control: form.control, name: "kind" });
  const assetId = useWatch({ control: form.control, name: "assetId" });
  const roomError = useFieldError("roomId", form.control);
  const errors = form.formState.errors;
  const photosError = errors.root?.photos?.message;
  const problemCount = ["roomId", "assetId", "description", "title"].filter((k) => errors[k as keyof typeof errors]).length + (photosError ? 1 : 0);
  const firstProblem = (errors.roomId ?? errors.assetId ?? errors.description ?? errors.title)?.message ?? photosError;
  const [busy, start] = useTransition();

  // The asset's own priority decides (03 §5); otherwise the requester says.
  useEffect(() => {
    let live = true;
    if (!assetId || assetId === WHOLE_ROOM || kind !== "maintenance") {
      const t = setTimeout(() => live && setLocked(null), 0);
      return () => {
        live = false;
        clearTimeout(t);
      };
    }
    assetPriority(assetId).then((p) => live && setLocked(p));
    return () => {
      live = false;
    };
  }, [assetId, kind]);

  const shown = SLOTS.filter((k, i) => i === 0 || photos.stateOf(SLOTS[i - 1]).status !== "empty");
  const submit = form.handleSubmit(
    (v) =>
      start(async () => {
        const r = await raiseFieldRequest({
          kind: v.kind,
          roomId: v.roomId,
          assetId: v.kind === "maintenance" && v.assetId !== WHOLE_ROOM ? v.assetId : "",
          title: v.title,
          description: v.description,
          priority: locked ?? v.priority,
          photos: SLOTS.map((k) => photos.pathOf(k)).filter(Boolean),
        });
        if (r.id) router.replace(`/mobile/requests/${r.id}?new=1${r.error ? `&note=${encodeURIComponent(r.error)}` : ""}`);
        else setToast(r.error ?? "The request couldn't be sent. Try again.");
      }),
    (e) => {
      // Scroll to the first thing to fix.
      const field = (["roomId", "assetId", "description"] as const).find((k) => e[k]) ?? (e.root?.photos ? "photos" : null);
      if (field) document.getElementById(`req-${field}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    },
  );

  return (
    <FormProvider {...form}>
      {photos.input}
      <ScreenHeader kicker="New request" title="Report a problem" backHref={backHref} />
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 [&>*]:shrink-0">
        {kinds.length > 1 ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-[15px] font-semibold">Type</span>
            <SegmentedControl
              label="Type"
              value={kind}
              onChange={(k) => form.setValue("kind", k as Kind, { shouldDirty: true })}
              options={[
                { value: "maintenance", label: "Maintenance", icon: Wrench },
                { value: "housekeeping", label: "Housekeeping", icon: Sparkles },
              ]}
            />
          </div>
        ) : null}

        <div id="req-roomId" className="scroll-mt-4">
          {roomLocked && room ? (
            <Card className="gap-1">
              <span className="text-sm text-text-2">Room</span>
              <span className="flex items-center gap-2 text-[17px] font-semibold">
                <DoorOpen className="h-5 w-5 text-primary" strokeWidth={2} aria-hidden />
                {room.name} ({room.code}) · {room.building}
              </span>
              {!fromScan ? null : (
                <TextButton className="self-start" onClick={() => setRoomLocked(false)}>
                  Choose another room
                </TextButton>
              )}
            </Card>
          ) : (
            <RoomFinder
              onPick={async (r) => {
                const assets = await roomEquipment(r.id);
                setRoom({ ...r, building: r.place, assets });
                form.setValue("roomId", r.id, { shouldValidate: form.formState.isSubmitted });
                form.setValue("assetId", "");
                setRoomLocked(true);
              }}
              error={roomError}
            />
          )}
        </div>

        {kind === "maintenance" && room && room.assets.length ? (
          <div id="req-assetId" className="scroll-mt-4">
            <PhoneSelect
              name="assetId"
              label="Equipment"
              required
              placeholder="Choose the equipment"
              options={[...room.assets.map((a) => ({ value: a.id, label: `${a.name} · ${a.code}` })), { value: WHOLE_ROOM, label: "Something else in the room" }]}
            />
          </div>
        ) : null}

        {locked ? (
          <Card className="flex-row items-center gap-3">
            <Lock className="h-5 w-5 shrink-0 text-text-2" strokeWidth={2} aria-hidden />
            <span className="flex-1 text-[15px] text-text-2">Priority is set for this equipment</span>
            <PriorityPill value={locked} />
          </Card>
        ) : (
          <PhoneSelect
            name="priority"
            label="How urgent is it?"
            options={(["low", "medium", "high", "critical"] as const).map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
          />
        )}

        <div id="req-description" className="scroll-mt-4 flex flex-col gap-4">
          <PhoneTextArea name="description" label="What's wrong?" required rows={4} maxLength={2000} placeholder="e.g. The AC is making a loud grinding noise and not cooling" />
          <PhoneText name="title" label="Short title" maxLength={160} hint="Optional. The start of the description is used if empty." />
        </div>

        <div id="req-photos" className="scroll-mt-4 flex flex-col gap-2.5">
          <span className="text-[15px] font-semibold">Photos (up to 3)</span>
          {shown.map((k, i) => (
            <PhotoCapture key={k} label={i === 0 ? "Photo of the problem" : "Another photo"} state={photos.stateOf(k)} onTake={() => photos.take(k)} onRetry={() => photos.retry(k)} />
          ))}
          <StepError>{photosError}</StepError>
        </div>
      </main>

      <StickyActionBar>
        {problemCount ? (
          <p role="alert" className="m-0 text-[15px] font-medium text-danger">
            {problemCount === 1 ? firstProblem : `${problemCount} things to fix first, shown in red above.`}
          </p>
        ) : null}
        <Button icon={Send} loading={busy} onClick={() => void submit()}>
          Send request
        </Button>
      </StickyActionBar>

      {toast ? (
        <div className="pointer-events-none absolute inset-x-3 bottom-[calc(110px+env(safe-area-inset-bottom))] z-40">
          <div className="pointer-events-auto">
            <Toast tone="error" onDismiss={() => setToast(null)}>
              {toast}
            </Toast>
          </div>
        </div>
      ) : null}
    </FormProvider>
  );
}

function RoomFinder({ onPick, error }: { onPick: (r: { id: string; code: string; name: string; place: string }) => void; error?: string }) {
  const [q, setQ] = useState("");
  const [list, setList] = useState<{ id: string; code: string; name: string; place: string }[] | null>(null);
  const [busy, start] = useTransition();
  const search = () => start(async () => setList(await findRooms(q)));
  return (
    <div className="flex flex-col gap-2">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
        className="flex items-end gap-2"
      >
        <div className="flex-1">
          <TextField label="Room" required icon={Search} type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, number or building" error={error} />
        </div>
        <Button type="submit" size="lg" block={false} variant="secondary" loading={busy}>
          Find
        </Button>
      </form>
      {list ? (
        list.length === 0 ? (
          <p className="m-0 text-[15px] text-text-2">No room matches. Try another word.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {list.slice(0, 20).map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onPick(r)} className="flex min-h-12 w-full items-center gap-2 rounded-xl border border-border bg-surface px-3 text-left hover:border-border-strong">
                  <DoorOpen className="h-5 w-5 shrink-0 text-primary" strokeWidth={2} aria-hidden />
                  <span className="flex-1 text-base">
                    {r.name} <span className="text-sm text-text-2">· {r.place}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}
