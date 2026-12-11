"use client";

import { useState, useTransition } from "react";
import { FormProvider, useWatch } from "react-hook-form";
import { MapPin } from "lucide-react";
import { BottomSheet, Button, Card, CardTitle, Toast } from "@/components/field";
import { PhoneDate, PhoneSelect, PhoneText } from "@/components/form/phone-fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { specInputValue } from "@/lib/assets";
import { registerIssuedAsset } from "@/lib/requisition-actions";
import type { UnitToRegister } from "@/lib/requisitions-server";
import { registerAssetSchema, type RegisterAssetValues } from "@/lib/schemas/procurement-forms";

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
  // The same rules as the desk's (src/lib/schemas/procurement-forms.ts).
  const form = useZodForm<RegisterAssetValues>(registerAssetSchema(unit.fields), {
    buildingId: "",
    roomId: "",
    name: unit.name,
    serial: "",
    installedOn: today,
    spec: Object.fromEntries(unit.fields.map((f) => [f.key, specInputValue(f, unit.specValues[f.key])])),
  });
  const buildingId = useWatch({ control: form.control, name: "buildingId" });
  const roomId = useWatch({ control: form.control, name: "roomId" });
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const rooms = places.rooms.filter((r) => r.buildingId === buildingId);
  const register = form.handleSubmit((v) =>
    start(async () => {
      const r = await registerIssuedAsset(unit.id, { roomId: v.roomId, name: v.name, serialNo: v.serial, installedOn: v.installedOn, spec: v.spec });
      if (r.error) setError(r.error);
      else onDone(r.success ?? "Registered.");
    }),
  );

  return (
    <BottomSheet title={`Register ${unit.name}`} onClose={() => !busy && onClose()} preventClose={busy}>
      <FormProvider {...form}>
        <div className="flex flex-col gap-4">
          <PhoneSelect
            name="buildingId"
            label="Building or block"
            required
            placeholder="Choose"
            onChange={() => form.setValue("roomId", "")}
            options={places.buildings.map((b) => ({ value: b.id, label: b.name }))}
          />
          <PhoneSelect
            name="roomId"
            label="Room or area"
            required
            placeholder={buildingId ? "Choose" : "Choose a building first"}
            disabled={!buildingId}
            options={rooms.map((r) => ({ value: r.id, label: `${r.name} (${r.code})` }))}
          />
          <PhoneText name="serial" label="Serial number" maxLength={80} hint="On the label of this unit. Optional." />
          <PhoneDate name="installedOn" label="Installed on" />
          <PhoneText name="name" label="Name" maxLength={120} hint="How it shows in the asset list." />
          {unit.fields.map((f) =>
            f.type === "date" ? (
              <PhoneDate key={f.key} name={`spec.${f.key}`} label={f.label} optional={!f.required} />
            ) : (
              <PhoneText
                key={f.key}
                name={`spec.${f.key}`}
                label={f.unit ? `${f.label} (${f.unit})` : f.label}
                required={f.required}
                inputMode={f.type === "number" ? "decimal" : undefined}
                maxLength={200}
              />
            ),
          )}
          {error ? <p className="m-0 text-[15px] font-medium text-danger">{error}</p> : null}
          <Button icon={MapPin} loading={busy} disabled={!roomId} onClick={() => void register()}>
            Register the asset
          </Button>
        </div>
      </FormProvider>
    </BottomSheet>
  );
}
