"use client";

import { useTransition } from "react";
import { FormProvider, useWatch } from "react-hook-form";
import { FormCheckbox, FormRootError, FormSelect, FormText } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { roomSchema, type RoomValues } from "@/lib/schemas/location";
import { floorOptions } from "@/lib/locations";
import { saveRoom, type SavedRoom } from "../actions";
import type { RoomRow } from "../data";

type Option = { value: string; label: string };

// Add or edit a room: on Rooms, and from the asset wizard (owner, 10-12-2026:
// add a room without leaving it). Its form stops its submit event at its own
// edge, so it can open over the wizard's form.

export function RoomDialog({
  room,
  defaultBuilding,
  buildings,
  floorsByBuilding,
  roomTypes,
  showReservable,
  onClose,
  onDone,
}: {
  room: RoomRow | null;
  defaultBuilding: string | null;
  buildings: Option[];
  floorsByBuilding: Record<string, number | null>;
  roomTypes: Option[];
  showReservable: boolean;
  onClose: () => void;
  /** After a save: the message, and a new room's id, number and name. */
  onDone: (result: SavedRoom) => void;
}) {
  const buildingValue = room?.buildingId ?? defaultBuilding ?? (buildings.length === 1 ? buildings[0].value : "");
  const form = useZodForm<RoomValues>(roomSchema, {
    name: room?.name ?? "",
    buildingId: buildingValue,
    roomTypeId: room?.roomTypeId ?? "",
    floor: room?.floor ?? "",
    areaSqft: room?.areaSqft != null ? String(room.areaSqft) : "",
    status: room?.status === "under_maintenance" ? "under_maintenance" : "available",
    isReservable: room?.isReservable ?? true,
  });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await saveRoom(room?.id ?? null, v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result);
    }),
  );

  // The floor list follows the chosen building's floors; a room's older
  // value that isn't in the list stays selectable.
  const buildingId = useWatch({ control: form.control, name: "buildingId" });
  const floors = floorOptions(floorsByBuilding[buildingId]);
  const current = room?.floor ?? "";
  const floorChoices = current && !floors.includes(current) ? [...floors, current] : floors;

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <FormProvider {...form}>
          <form
            noValidate
            className="contents"
            onSubmit={(e) => {
              // Over the asset wizard: don't submit its form too.
              e.stopPropagation();
              void submit(e);
            }}
          >
            <DialogHeader>
              <DialogTitle className="text-card-title">{room ? `Edit ${room.name}` : "Add room"}</DialogTitle>
              <DialogDescription>
                {room ? room.code : "A room or an area (corridor, lawn, plant room). The number (ROM-…) is given when you save."}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <FormText label="Name" name="name" required maxLength={80} placeholder="e.g. Classroom 204" />
              <FormSelect
                label="Building"
                name="buildingId"
                onChange={() => form.setValue("floor", current)}
                options={[...(buildingValue ? [] : [{ value: "", label: "Choose a building" }]), ...buildings]}
                help={room ? "Changing the building moves the room; its number stays." : undefined}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormSelect label="Type" name="roomTypeId" options={[{ value: "", label: "No type" }, ...roomTypes]} />
                {floors.length > 0 ? (
                  <FormSelect label="Floor" name="floor" optional options={[{ value: "", label: "Not set" }, ...floorChoices.map((f) => ({ value: f, label: f }))]} />
                ) : (
                  <FormText
                    label="Floor"
                    name="floor"
                    optional
                    maxLength={30}
                    placeholder="e.g. Ground floor"
                    help={buildingId ? "Set the building's floors on Campuses & buildings to choose from a list." : undefined}
                  />
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormText label="Area" name="areaSqft" optional inputMode="decimal" suffix="sq ft" />
                <FormSelect
                  label="Status"
                  name="status"
                  options={[
                    { value: "available", label: "Available" },
                    { value: "under_maintenance", label: "Under maintenance" },
                  ]}
                />
              </div>
              {showReservable && <FormCheckbox name="isReservable" label="Can be booked" description="Staff can reserve this room by the hour." />}
              <FormRootError />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={pending}>
                {room ? "Save" : "Add room"}
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
