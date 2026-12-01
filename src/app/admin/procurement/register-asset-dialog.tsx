"use client";

import { useState, useTransition } from "react";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TextField, inputClass } from "@/components/ui/field";
import { specInputValue } from "@/lib/assets";
import { registerIssuedAsset } from "@/lib/requisition-actions";
import type { UnitToRegister } from "@/lib/requisitions-server";
import { cn } from "cn";

export type RegisterPlaces = {
  buildings: { id: string; name: string }[];
  rooms: { id: string; name: string; code: string; buildingId: string }[];
};

/** Register an issued asset on the desk: the requester, or an Admin (owner,
 *  28-11-2026). Saving it creates the asset in that room. */
export function RegisterAssetDialog({
  unit,
  places,
  today,
  onClose,
  onDone,
}: {
  unit: UnitToRegister;
  places: RegisterPlaces;
  /** DD-MM-YYYY. */
  today: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [buildingId, setBuildingId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [name, setName] = useState(unit.name);
  const [serial, setSerial] = useState("");
  const [installedOn, setInstalledOn] = useState(today);
  const [spec, setSpec] = useState<Record<string, string>>(() =>
    Object.fromEntries(unit.fields.map((f) => [f.key, specInputValue(f, unit.specValues[f.key])])),
  );
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const rooms = places.rooms.filter((r) => r.buildingId === buildingId);
  const select = cn(inputClass, "cursor-pointer pr-8");

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle className="text-card-title">Register {unit.name}</DialogTitle>
          <DialogDescription>
            {unit.description} · {unit.spareCode}. It becomes an asset in the room you choose.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ra-building" className="text-[13px] font-medium">
              Building or block
            </label>
            <select
              id="ra-building"
              className={select}
              value={buildingId}
              aria-invalid={tried && !buildingId ? true : undefined}
              onChange={(e) => {
                setBuildingId(e.target.value);
                setRoomId("");
              }}
            >
              <option value="">Choose</option>
              {places.buildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ra-room" className="text-[13px] font-medium">
              Room or area
            </label>
            <select
              id="ra-room"
              className={select}
              value={roomId}
              disabled={!buildingId}
              aria-invalid={tried && !roomId ? true : undefined}
              onChange={(e) => setRoomId(e.target.value)}
            >
              <option value="">{buildingId ? "Choose" : "Choose a building first"}</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.code})
                </option>
              ))}
            </select>
            {tried && !roomId && <p className="text-xs font-medium text-danger">Choose where it is.</p>}
          </div>
          <TextField label="Serial number" name="ra-serial" optional maxLength={80} value={serial} onChange={(e) => setSerial(e.target.value)} />
          <DateField label="Installed on" name="ra-installed" value={installedOn} onChange={setInstalledOn} />
          <TextField label="Name" name="ra-name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          {unit.fields.map((f) =>
            f.type === "date" ? (
              <DateField
                key={f.key}
                label={f.label}
                name={`ra-${f.key}`}
                optional={!f.required}
                value={spec[f.key] ?? ""}
                onChange={(v) => setSpec((s) => ({ ...s, [f.key]: v }))}
              />
            ) : (
              <TextField
                key={f.key}
                label={f.unit ? `${f.label} (${f.unit})` : f.label}
                name={`ra-${f.key}`}
                optional={!f.required}
                maxLength={200}
                inputMode={f.type === "number" ? "decimal" : undefined}
                value={spec[f.key] ?? ""}
                onChange={(e) => setSpec((s) => ({ ...s, [f.key]: e.target.value }))}
              />
            ),
          )}
        </div>
        {error && <p className="text-small font-medium text-danger">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="button"
            loading={busy}
            onClick={() => {
              setTried(true);
              if (!roomId) return;
              start(async () => {
                const r = await registerIssuedAsset(unit.id, { roomId, name, serialNo: serial, installedOn, spec });
                if (r.error) setError(r.error);
                else onDone(r.success ?? "Registered.");
              });
            }}
          >
            <MapPin aria-hidden /> Register the asset
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
