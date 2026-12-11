// Dashboard · Rooms in use now (owner, 09-12-2026): who is checked in where.

export type RoomInUse = {
  id: string;
  code: string;
  name: string;
  place: string;
  people: { name: string; role: string | null; since: string }[];
};

export type RoomsInUseData = { rooms: RoomInUse[]; totalRooms: number };

export type RoomRow = { id: string; code: string; name: string; building_id: string };
export type BuildingRow = { id: string; name: string };
export type InsideRow = { room_id: string; user_name: string; user_role: string | null; checked_in_at: string };

/** The occupied rooms, busiest first then by name, each with who is inside
 *  (in the order they checked in). */
export function buildRoomsInUse(rooms: readonly RoomRow[], buildings: readonly BuildingRow[], inside: readonly InsideRow[]): RoomsInUseData {
  const buildingName = new Map(buildings.map((b) => [b.id, b.name]));
  const byRoom = new Map<string, RoomInUse["people"]>();
  for (const l of inside) {
    const list = byRoom.get(l.room_id) ?? [];
    list.push({ name: l.user_name, role: l.user_role, since: l.checked_in_at });
    byRoom.set(l.room_id, list);
  }
  const used = rooms
    .filter((r) => byRoom.has(r.id))
    .map((r) => ({ id: r.id, code: r.code, name: r.name, place: buildingName.get(r.building_id) ?? "", people: byRoom.get(r.id) ?? [] }))
    .sort((a, b) => b.people.length - a.people.length || a.name.localeCompare(b.name, "en", { numeric: true }));
  return { rooms: used, totalRooms: rooms.length };
}
