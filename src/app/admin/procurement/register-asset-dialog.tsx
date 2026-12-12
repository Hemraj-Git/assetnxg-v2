"use client";

import { useState, useTransition } from "react";
import { FormProvider, useWatch } from "react-hook-form";
import { MapPin } from "lucide-react";
import { FormDate, FormRootError, FormSelect, FormText } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { specInputValue } from "@/lib/assets";
import { registerIssuedAsset } from "@/lib/requisition-actions";
import type { UnitToRegister } from "@/lib/requisitions-server";
import { registerAssetSchema, type RegisterAssetValues } from "@/lib/schemas/procurement-forms";

export type RegisterPlaces = {
  buildings: { id: string; name: string }[];
  rooms: { id: string; name: string; code: string; buildingId: string }[];
};

/** Register an issued asset on the desk: the requester, or an Admin (owner,
 *  28-11-2026). Saving it creates the asset in that room. React Hook Form:
 *  each field shows its own problem. */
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
  const [schema] = useState(() => registerAssetSchema(unit.fields.map((f) => ({ key: f.key, label: f.label, required: Boolean(f.required) }))));
  const form = useZodForm<RegisterAssetValues>(schema, {
    buildingId: "",
    roomId: "",
    name: unit.name,
    serial: "",
    installedOn: today,
    spec: Object.fromEntries(unit.fields.map((f) => [f.key, specInputValue(f, unit.specValues[f.key])])),
  });
  const [busy, start] = useTransition();
  const buildingId = useWatch({ control: form.control, name: "buildingId" });
  const rooms = places.rooms.filter((r) => r.buildingId === buildingId);
  const submit = form.handleSubmit((v) => {
    form.clearErrors("root.server");
    start(async () => {
      const r = await registerIssuedAsset(unit.id, { roomId: v.roomId, name: v.name, serialNo: v.serial, installedOn: v.installedOn, spec: v.spec });
      if (r.error) form.setError("root.server", { message: r.error });
      else onDone(r.success ?? "Registered.");
    });
  });

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent size="md">
        <FormProvider {...form}>
          <DialogHeader>
            <DialogTitle className="text-card-title">Register {unit.name}</DialogTitle>
            <DialogDescription>
              {unit.description} · {unit.spareCode}. It becomes an asset in the room you choose.
            </DialogDescription>
          </DialogHeader>
          <FormRootError />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormSelect
              label="Building or block"
              name="buildingId"
              options={[{ value: "", label: "Choose" }, ...places.buildings.map((b) => ({ value: b.id, label: b.name }))]}
              // A new building: choose its room again.
              onChange={() => form.setValue("roomId", "")}
            />
            <FormSelect
              label="Room or area"
              name="roomId"
              disabled={!buildingId}
              options={[{ value: "", label: buildingId ? "Choose" : "Choose a building first" }, ...rooms.map((r) => ({ value: r.id, label: `${r.name} (${r.code})` }))]}
            />
            <FormText label="Serial number" name="serial" optional maxLength={80} />
            <FormDate label="Installed on" name="installedOn" />
            <FormText label="Name" name="name" maxLength={120} />
            {unit.fields.map((f) =>
              f.type === "date" ? (
                <FormDate key={f.key} label={f.label} name={`spec.${f.key}`} optional={!f.required} />
              ) : (
                <FormText
                  key={f.key}
                  label={f.unit ? `${f.label} (${f.unit})` : f.label}
                  name={`spec.${f.key}`}
                  optional={!f.required}
                  maxLength={200}
                  inputMode={f.type === "number" ? "decimal" : undefined}
                />
              ),
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="button" loading={busy} onClick={() => void submit()}>
              <MapPin aria-hidden /> Register the asset
            </Button>
          </DialogFooter>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
