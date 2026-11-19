"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { DoorOpen, Lock, Search, Send, Sparkles, Wrench } from "lucide-react";
import { Button, Card, PhotoCapture, PriorityPill, ScreenHeader, SegmentedControl, SelectField, StickyActionBar, TextAreaField, TextButton, TextField, Toast } from "@/components/field";
import { usePhotoSlots } from "@/components/field/use-photo-slots";
import { PRIORITY_LABEL } from "@/lib/categories";
import { newRequestProblems, WHOLE_ROOM, type NewRequestField } from "@/lib/field-requests";
import { StepError } from "../../jobs/[id]/sections";
import { assetPriority, findRooms, raiseFieldRequest, roomEquipment } from "../actions";

type Room = { id: string; name: string; code: string; building: string; assets: { id: string; code: string; name: string }[] };
type Kind = "maintenance" | "housekeeping";
const SLOTS = ["p1", "p2", "p3"] as const;

export function NewRequestForm({ kinds, room: fromScan, asset: scannedAsset, backHref }: { kinds: Kind[]; room: Room | null; asset: { id: string; priority: string | null } | null; backHref: string }) {
  const router = useRouter();
  const [kind, setKind] = useState<Kind>(kinds[0]);
  const [room, setRoom] = useState<Room | null>(fromScan);
  const [roomLocked, setRoomLocked] = useState(Boolean(fromScan));
  const [assetId, setAssetId] = useState(scannedAsset?.id ?? "");
  const [locked, setLocked] = useState<string | null>(scannedAsset?.priority ?? null);
  const [priority, setPriority] = useState("medium");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const onInvalid = useCallback((t: string) => setToast(t), [setToast]);
  // One folder for this draft's photos.
  const [draftId] = useState(() => crypto.randomUUID());
  const target = useMemo(() => ({ table: "service_requests" as const, recordId: draftId }), [draftId]);
  const photos = usePhotoSlots(target, {}, onInvalid);
  const [tried, setTried] = useState(false);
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
  const draft = {
    kind,
    roomId: room?.id ?? "",
    roomHasEquipment: (room?.assets.length ?? 0) > 0,
    assetId,
    description,
    uploading: photos.uploading,
    failed: photos.failed,
  };
  const problems = tried ? newRequestProblems(draft) : [];
  const err = (f: NewRequestField) => problems.find((p) => p.field === f)?.message;

  const submit = () => {
    setTried(true);
    const found = newRequestProblems(draft);
    if (found.length) {
      document.getElementById(`req-${found[0].field}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    start(async () => {
      const r = await raiseFieldRequest({
        kind,
        roomId: room!.id,
        assetId: kind === "maintenance" && assetId !== WHOLE_ROOM ? assetId : "",
        title,
        description,
        priority: locked ?? priority,
        photos: SLOTS.map((k) => photos.pathOf(k)).filter(Boolean),
      });
      if (r.id) router.replace(`/mobile/requests/${r.id}?new=1${r.error ? `&note=${encodeURIComponent(r.error)}` : ""}`);
      else setToast(r.error ?? "The request couldn't be sent. Try again.");
    });
  };

  return (
    <>
      {photos.input}
      <ScreenHeader kicker="New request" title="Report a problem" backHref={backHref} />
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 [&>*]:shrink-0">
        {kinds.length > 1 ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-[15px] font-semibold">Type</span>
            <SegmentedControl
              label="Type"
              value={kind}
              onChange={setKind}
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
                setAssetId("");
                setRoomLocked(true);
              }}
              error={err("roomId")}
            />
          )}
        </div>

        {kind === "maintenance" && room && room.assets.length ? (
          <div id="req-assetId" className="scroll-mt-4">
            <SelectField
              label="Equipment"
              required
              placeholder="Choose the equipment"
              value={assetId}
              onChange={(e) => setAssetId(e.target.value)}
              error={err("assetId")}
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
          <SelectField
            label="How urgent is it?"
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            options={(["low", "medium", "high", "critical"] as const).map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
          />
        )}

        <div id="req-description" className="scroll-mt-4 flex flex-col gap-4">
          <TextAreaField label="What's wrong?" required rows={4} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. The AC is making a loud grinding noise and not cooling" error={err("description")} />
          <TextField label="Short title" maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} hint="Optional. The start of the description is used if empty." />
        </div>

        <div id="req-photos" className="scroll-mt-4 flex flex-col gap-2.5">
          <span className="text-[15px] font-semibold">Photos (up to 3)</span>
          {shown.map((k, i) => (
            <PhotoCapture key={k} label={i === 0 ? "Photo of the problem" : "Another photo"} state={photos.stateOf(k)} onTake={() => photos.take(k)} onRetry={() => photos.retry(k)} />
          ))}
          <StepError>{err("photos")}</StepError>
        </div>
      </main>

      <StickyActionBar>
        {problems.length ? (
          <p role="alert" className="m-0 text-[15px] font-medium text-danger">
            {problems.length === 1 ? problems[0].message : `${problems.length} things to fix first, shown in red above.`}
          </p>
        ) : null}
        <Button icon={Send} loading={busy} onClick={submit}>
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
    </>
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
