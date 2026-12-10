import { describe, expect, it } from "vitest";
import { groupGuests, matchGuest } from "./guests";

describe("groupGuests", () => {
  const visits = [
    { userId: "u1", name: "Asha", email: "Asha@Example.com", phone: "98000 00001", joinedAt: "2026-12-01T10:00:00Z" },
    { userId: "u2", name: "Asha R", email: "asha@example.com", phone: "98000 00009", joinedAt: "2026-12-08T10:00:00Z" },
    { userId: "u3", name: "Ravi", email: "ravi@example.com", phone: "98000 00002", joinedAt: "2026-12-05T10:00:00Z" },
    { userId: "u4", name: null, email: null, phone: null, joinedAt: "2026-12-06T10:00:00Z" },
  ];
  it("one row per email, newest visit first, the latest name and phone", () => {
    const rows = groupGuests(visits, [], []);
    expect(rows.map((r) => r.name)).toEqual(["Asha R", "Visitor", "Ravi"]);
    expect(rows[0]).toMatchObject({ email: "asha@example.com", phone: "98000 00009", visits: 2, firstVisit: "2026-12-01T10:00:00Z", lastVisit: "2026-12-08T10:00:00Z" });
  });
  it("counts check-ins and requests by login or email", () => {
    const rows = groupGuests(
      visits,
      [{ userId: "u1", guestEmail: null }, { userId: null, guestEmail: "ASHA@example.com" }, { userId: "u3", guestEmail: "ravi@example.com" }, { userId: "staff", guestEmail: null }],
      [{ requestedBy: "u2", requesterEmail: null }, { requestedBy: null, requesterEmail: "nobody@example.com" }],
    );
    expect(rows.find((r) => r.email === "asha@example.com")).toMatchObject({ checkIns: 2, requests: 1 });
    expect(rows.find((r) => r.email === "ravi@example.com")).toMatchObject({ checkIns: 1, requests: 0 });
  });
  it("search matches name, email or phone", () => {
    const [row] = groupGuests(visits.slice(0, 1), [], []);
    expect(matchGuest(row, "asha")).toBe(true);
    expect(matchGuest(row, "00001")).toBe(true);
    expect(matchGuest(row, "ravi")).toBe(false);
  });
});
