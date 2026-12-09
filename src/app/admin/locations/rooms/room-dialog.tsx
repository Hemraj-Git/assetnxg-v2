"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CheckboxRow, FormMessage, SelectField, TextField } from "@/components/ui/field";
import { initialActionState } from "@/lib/form-actions";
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
  const [state, action, pending] = useActionState(async (prev: SavedRoom, formData: FormData) => {
    const result = await saveRoom(room?.id ?? null, prev, formData);
    if (result.success) onDone(result);
    return result;
  }, initialActionState as SavedRoom);

  const buildingValue = room?.buildingId ?? defaultBuilding ?? (buildings.length === 1 ? buildings[0].value : "");
  // The floor list follows the chosen building's floors; a room's older
  // value that isn't in the list stays selectable.
  const [buildingId, setBuildingId] = useState(buildingValue);
  const floors = floorOptions(floorsByBuilding[buildingId]);
  const current = room?.floor ?? "";
  const floorChoices = current && !floors.includes(current) ? [...floors, current] : floors;

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <form action={action} noValidate className="contents" onSubmit={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle className="text-card-title">{room ? `Edit ${room.name}` : "Add room"}</DialogTitle>
            <DialogDescription>
              {room ? room.code : "A room or an area (corridor, lawn, plant room). The number (ROM-…) is given when you save."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <TextField label="Name" name="name" required maxLength={80} defaultValue={room?.name ?? ""} placeholder="e.g. Classroom 204" />
            <SelectField
              label="Building"
              name="building_id"
              value={buildingId}
              onChange={(e) => setBuildingId(e.target.value)}
              options={[...(buildingValue ? [] : [{ value: "", label: "Choose a building" }]), ...buildings]}
              help={room ? "Changing the building moves the room; its number stays." : undefined}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Type"
                name="room_type_id"
                defaultValue={room?.roomTypeId ?? ""}
                options={[{ value: "", label: "No type" }, ...roomTypes]}
              />
              {floors.length > 0 ? (
                <SelectField
                  key={buildingId}
                  label="Floor"
                  name="floor"
                  optional
                  defaultValue={current}
                  options={[{ value: "", label: "Not set" }, ...floorChoices.map((f) => ({ value: f, label: f }))]}
                />
              ) : (
                <TextField
                  key={buildingId}
                  label="Floor"
                  name="floor"
                  optional
                  maxLength={30}
                  defaultValue={current}
                  placeholder="e.g. Ground floor"
                  help={buildingId ? "Set the building's floors on Campuses & buildings to choose from a list." : undefined}
                />
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Area"
                name="area_sqft"
                optional
                inputMode="decimal"
                suffix="sq ft"
                defaultValue={room?.areaSqft ?? ""}
              />
              <SelectField
                label="Status"
                name="status"
                defaultValue={room?.status ?? "available"}
                options={[
                  { value: "available", label: "Available" },
                  { value: "under_maintenance", label: "Under maintenance" },
                ]}
              />
            </div>
            {showReservable && (
              <CheckboxRow
                name="is_reservable"
                value="on"
                title="Can be booked"
                description="Staff can reserve this room by the hour."
                defaultChecked={room?.isReservable ?? true}
              />
            )}
            {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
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
      </DialogContent>
    </Dialog>
  );
}
