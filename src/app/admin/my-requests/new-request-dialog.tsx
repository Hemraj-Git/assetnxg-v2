"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { DoorOpen, Lock, Search } from "lucide-react";
import { PhotoCapture } from "@/components/field";
import { usePhotoSlots } from "@/components/field/use-photo-slots";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SelectField, TextField, inputClass } from "@/components/ui/field";
import { assetPriority, findRooms, raiseFieldRequest, roomEquipment } from "@/app/mobile/requests/actions";
import { PRIORITY_LABEL, SLA_PRIORITIES, type SlaPriority } from "@/lib/categories";
import { newRequestProblems, WHOLE_ROOM, type NewRequestField } from "@/lib/field-requests";
import { REQUEST_KIND_LABEL } from "@/lib/service-requests";
import { cn } from "cn";

type Kind = "maintenance" | "housekeeping";
type Room = { id: string; code: string; name: string; place: string; assets: { id: string; code: string; name: string }[] };
const SLOTS = ["p1", "p2", "p3"] as const;

/** Report a problem from the desktop: the same rules and the same saving as
 *  the phone's form (mobile/requests/new). Mounted only while open, so it
 *  starts empty every time. */
export function NewRequestDialog({ kinds, onClose, onDone }: { kinds: Kind[]; onClose: () => void; onDone: (r: { id: string; code: string; note: string | null }) => void }) {
  const [kind, setKind] = useState<Kind>(kinds[0]);
  const [room, setRoom] = useState<Room | null>(null);
  const [assetId, setAssetId] = useState("");
  const [locked, setLocked] = useState<{ asset: string; priority: string | null } | null>(null);
  const [priority, setPriority] = useState("medium");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const [draftId] = useState(() => crypto.randomUUID());
  const target = useMemo(() => ({ table: "service_requests" as const, recordId: draftId }), [draftId]);
  const onInvalid = useCallback((t: string) => setError(t), []);
  const photos = usePhotoSlots(target, {}, onInvalid);

  // The equipment's own priority decides (03 §5); otherwise the person says.
  useEffect(() => {
    if (!assetId || assetId === WHOLE_ROOM) return;
    let live = true;
    assetPriority(assetId).then((p) => live && setLocked({ asset: assetId, priority: p }));
    return () => {
      live = false;
    };
  }, [assetId]);
  const fixed = kind === "maintenance" && locked?.asset === assetId ? locked.priority : null;

  const shown = SLOTS.filter((k, i) => i === 0 || photos.stateOf(SLOTS[i - 1]).status !== "empty");
  const draft = { kind, roomId: room?.id ?? "", roomHasEquipment: (room?.assets.length ?? 0) > 0, assetId, description, uploading: photos.uploading, failed: photos.failed };
  const problems = tried ? newRequestProblems(draft) : [];
  const err = (f: NewRequestField) => problems.find((p) => p.field === f)?.message;

  const submit = () => {
    setTried(true);
    setError(null);
    if (newRequestProblems(draft).length) return;
    start(async () => {
      const r = await raiseFieldRequest({
        kind,
        roomId: room!.id,
        assetId: kind === "maintenance" && assetId !== WHOLE_ROOM ? assetId : "",
        title,
        description,
        priority: fixed ?? priority,
        photos: SLOTS.map((k) => photos.pathOf(k)).filter(Boolean),
      });
      // Raised, even when a photo couldn't be added: never a second time.
      if (r.id && r.code) onDone({ id: r.id, code: r.code, note: r.error });
      else setError(r.error ?? "The request couldn't be sent. Try again.");
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent size="md">
        {photos.input}
        <DialogHeader>
          <DialogTitle className="text-card-title">Report a problem</DialogTitle>
          <DialogDescription>The facility team is told at once. The number (SR-…) is given when you send it.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {kinds.length > 1 && (
            <SelectField label="Type" name="kind" value={kind} onChange={(e) => setKind(e.target.value as Kind)} options={kinds.map((k) => ({ value: k, label: REQUEST_KIND_LABEL[k] }))} className="sm:max-w-60" />
          )}
          {room ? (
            <div className="flex flex-wrap items-center gap-2 rounded-sm border border-border bg-sunken px-3 py-2 text-body">
              <DoorOpen aria-hidden className="size-4 text-primary" />
              <span className="min-w-0 flex-1">
                <span className="font-medium">
                  {room.name} ({room.code})
                </span>{" "}
                <span className="text-text-2">· {room.place}</span>
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setRoom(null);
                  setAssetId("");
                }}
              >
                Change room
              </Button>
            </div>
          ) : (
            <RoomFinder
              error={err("roomId")}
              onPick={async (r) => {
                const assets = await roomEquipment(r.id);
                setRoom({ ...r, assets });
                setAssetId("");
              }}
            />
          )}
          {kind === "maintenance" && room && room.assets.length > 0 && (
            <SelectField
              label="Equipment"
              name="asset_id"
              value={assetId}
              onChange={(e) => setAssetId(e.target.value)}
              error={err("assetId")}
              options={[{ value: "", label: "Choose…" }, ...room.assets.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })), { value: WHOLE_ROOM, label: "Something else in the room" }]}
            />
          )}
          {fixed ? (
            <p className="flex items-center gap-2 text-body text-text-2">
              <Lock aria-hidden className="size-3.5" /> Priority: {PRIORITY_LABEL[fixed as SlaPriority] ?? fixed} · set by the equipment
            </p>
          ) : (
            <SelectField label="How urgent is it?" name="priority" value={priority} onChange={(e) => setPriority(e.target.value)} options={SLA_PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))} className="sm:max-w-60" />
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="my-request-description" className="text-[13px] leading-[18px] font-medium">
              What&apos;s wrong?
            </label>
            <textarea
              id="my-request-description"
              rows={4}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              aria-invalid={err("description") ? true : undefined}
              placeholder="e.g. The AC is making a loud grinding noise and not cooling"
              className={cn(inputClass, "h-auto min-h-24 py-2")}
            />
            {err("description") && <p className="text-xs font-medium text-danger">{err("description")}</p>}
          </div>
          <TextField label="Short title" name="title" optional maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} />
          <div className="flex flex-col gap-2">
            <span className="text-[13px] leading-[18px] font-medium">Photos (up to 3)</span>
            {shown.map((k, i) => (
              <PhotoCapture key={k} label={i === 0 ? "Photo of the problem" : "Another photo"} state={photos.stateOf(k)} onTake={() => photos.take(k)} onRetry={() => photos.retry(k)} />
            ))}
            {err("photos") && <p className="text-xs font-medium text-danger">{err("photos")}</p>}
          </div>
          {error && (
            <p role="alert" className="text-small font-medium text-danger">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" loading={busy} onClick={submit}>
            Send request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RoomFinder({ onPick, error }: { onPick: (r: { id: string; code: string; name: string; place: string }) => void; error?: string }) {
  const [q, setQ] = useState("");
  const [list, setList] = useState<{ id: string; code: string; name: string; place: string }[] | null>(null);
  const [busy, start] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <form
        role="search"
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => setList(await findRooms(q)));
        }}
      >
        <div className="min-w-0 flex-1">
          <TextField label="Room" name="room" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, number or building" error={error} />
        </div>
        <Button type="submit" variant="secondary" loading={busy}>
          <Search aria-hidden /> Find
        </Button>
      </form>
      {list &&
        (list.length === 0 ? (
          <p className="text-small text-text-2">No room matches. Try another word.</p>
        ) : (
          <ul className="flex max-h-52 flex-col gap-1 overflow-y-auto">
            {list.slice(0, 20).map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onPick(r)} className="flex min-h-9 w-full items-center gap-2 rounded-sm border border-border bg-surface px-3 text-left text-body hover:border-border-strong">
                  <DoorOpen aria-hidden className="size-4 text-primary" />
                  <span className="flex-1">
                    {r.name} <span className="text-text-2">· {r.place}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
