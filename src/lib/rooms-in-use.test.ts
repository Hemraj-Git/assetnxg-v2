import { describe, expect, it } from "vitest";
import { buildRoomsInUse } from "./rooms-in-use";

describe("buildRoomsInUse", () => {
  const rooms = [
    { id: "r1", code: "ROM-0001", name: "Lab 10", building_id: "b1" },
    { id: "r2", code: "ROM-0002", name: "Lab 2", building_id: "b1" },
    { id: "r3", code: "ROM-0003", name: "Store", building_id: "b2" },
  ];
  const buildings = [{ id: "b1", name: "Main block" }];

  it("lists only occupied rooms, busiest first, then by name in number order", () => {
    const inside = [
      { room_id: "r1", user_name: "Asha", user_role: "technician", checked_in_at: "2026-12-11T03:00:00Z" },
      { room_id: "r2", user_name: "Ravi", user_role: "guest", checked_in_at: "2026-12-11T03:10:00Z" },
    ];
    const out = buildRoomsInUse(rooms, buildings, inside);
    expect(out.totalRooms).toBe(3);
    expect(out.rooms.map((r) => r.name)).toEqual(["Lab 2", "Lab 10"]);
    expect(out.rooms[0]).toMatchObject({ code: "ROM-0002", place: "Main block", people: [{ name: "Ravi", role: "guest", since: "2026-12-11T03:10:00Z" }] });
  });

  it("puts the room with more people first and keeps check-in order", () => {
    const inside = [
      { room_id: "r3", user_name: "A", user_role: null, checked_in_at: "1" },
      { room_id: "r1", user_name: "B", user_role: null, checked_in_at: "2" },
      { room_id: "r3", user_name: "C", user_role: null, checked_in_at: "3" },
    ];
    const out = buildRoomsInUse(rooms, buildings, inside);
    expect(out.rooms.map((r) => r.id)).toEqual(["r3", "r1"]);
    expect(out.rooms[0].people.map((p) => p.name)).toEqual(["A", "C"]);
    expect(out.rooms[0].place).toBe("");
  });

  it("is empty when nobody is checked in", () => {
    expect(buildRoomsInUse(rooms, buildings, [])).toEqual({ rooms: [], totalRooms: 3 });
  });
});
