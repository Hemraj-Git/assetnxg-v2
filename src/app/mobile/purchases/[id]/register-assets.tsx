"use client";

import { useState, useTransition } from "react";
import { MapPin } from "lucide-react";
import { BottomSheet, Button, Card, CardTitle, DateField, SelectField, TextField, Toast } from "@/components/field";
import { specInputValue } from "@/lib/assets";
import { registerIssuedAsset } from "@/lib/requisition-actions";
import type { UnitToRegister } from "@/lib/requisitions-server";

export type Places = {
  buildings: { id: string; name: string }[];
  rooms: { id: string; name: string; code: string; buildingId: string }[];
};

/** Assets issued to the requester, waiting for them to say where each one is,
 *  its serial number and details (owner, 28-11-2026). Saving one creates the
 *  asset in that room. */
export function RegisterAssets({ units, places, today }: { units: UnitToRegister[]; places: Places; today: string }) {
  const [open, setOpen] = useState<UnitToRegister | null>(null);
  const [toast, setToast] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  return (
    <Card className="border-primary/40">
      <CardTitle>To register ({units.length})</CardTitle>
      <p className="m-0 text-[15px] text-text-2">
        {units.length === 1 ? "This asset was given to you." : "These assets were given to you."} Say where each one is, with its serial number, so it
        can be looked after.
      </p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {units.map((u, i) => (
          <li key={u.id} className="flex items-center gap-3 border-t border-border pt-2 first:border-t-0 first:pt-0">
            <span className="flex-1 text-base">
              {u.name}
              {units.filter((x) => x.name === u.name).length > 1 ? <span className="text-text-2"> · unit {i + 1}</span> : null}
              <span className="block text-sm text-text-3">{u.spareCode}</span>
            </span>
            <Button block={false} icon={MapPin} onClick={() => setOpen(u)}>
              Register
            </Button>
          </li>
        ))}
      </ul>
      {open ? (
        <RegisterSheet
          key={open.id}
          unit={open}
          places={places}
          today={today}
          onClose={() => setOpen(null)}
          onDone={(text) => {
            setOpen(null);
            setToast({ tone: "success", text });
          }}
        />
      ) : null}
      {toast ? (
        <Toast tone={toast.tone} onDismiss={() => setToast(null)}>
          {toast.text}
        </Toast>
      ) : null}
    </Card>
  );
}

function RegisterSheet({
  unit,
  places,
  today,
  onClose,
  onDone,
}: {
  unit: UnitToRegister;
  places: Places;
  today: string;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const [buildingId, setBuildingId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [name, setName] = useState(unit.name);
  const [serial, setSerial] = useState("");
  const [installedOn, setInstalledOn] = useState(today);
  const [spec, setSpec] = useState<Record<string, string>>(() =>
    Object.fromEntries(unit.fields.map((f) => [f.key, specInputValue(f, unit.specValues[f.key])])),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const rooms = places.rooms.filter((r) => r.buildingId === buildingId);

  return (
    <BottomSheet title={`Register ${unit.name}`} onClose={() => !busy && onClose()} preventClose={busy}>
      <div className="flex flex-col gap-4">
        <SelectField
          label="Building or block"
          required
          placeholder="Choose"
          value={buildingId}
          onChange={(e) => {
            setBuildingId(e.target.value);
            setRoomId("");
          }}
          options={places.buildings.map((b) => ({ value: b.id, label: b.name }))}
        />
        <SelectField
          label="Room or area"
          required
          placeholder={buildingId ? "Choose" : "Choose a building first"}
          disabled={!buildingId}
          value={roomId}
          onChange={(e) => setRoomId(e.target.value)}
          options={rooms.map((r) => ({ value: r.id, label: `${r.name} (${r.code})` }))}
        />
        <TextField label="Serial number" maxLength={80} value={serial} onChange={(e) => setSerial(e.target.value)} hint="On the label of this unit. Optional." />
        <DateField label="Installed on" value={installedOn} onChange={setInstalledOn} />
        <TextField label="Name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} hint="How it shows in the asset list." />
        {unit.fields.map((f) =>
          f.type === "date" ? (
            <DateField key={f.key} label={f.label} optional={!f.required} value={spec[f.key] ?? ""} onChange={(v) => setSpec((s) => ({ ...s, [f.key]: v }))} />
          ) : (
            <TextField
              key={f.key}
              label={f.unit ? `${f.label} (${f.unit})` : f.label}
              required={f.required}
              inputMode={f.type === "number" ? "decimal" : undefined}
              maxLength={200}
              value={spec[f.key] ?? ""}
              onChange={(e) => setSpec((s) => ({ ...s, [f.key]: e.target.value }))}
            />
          ),
        )}
        {error ? <p className="m-0 text-[15px] font-medium text-danger">{error}</p> : null}
        <Button
          icon={MapPin}
          loading={busy}
          disabled={!roomId}
          onClick={() =>
            start(async () => {
              const r = await registerIssuedAsset(unit.id, { roomId, name, serialNo: serial, installedOn, spec });
              if (r.error) setError(r.error);
              else onDone(r.success ?? "Registered.");
            })
          }
        >
          Register the asset
        </Button>
      </div>
    </BottomSheet>
  );
}
