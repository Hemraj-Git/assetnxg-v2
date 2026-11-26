import { describe, expect, it } from "vitest";
import { applyTableParams, parseTableParams } from "@/lib/table-params";
import {
  NEW_DESIGNATION,
  PEOPLE_TABLE,
  cleanDesignationName,
  designationNameProblem,
  mergeRoles,
  parseDesignationChoice,
  personSearchText,
  personSortValue,
  type PersonRow,
} from "./people-table";

const base: PersonRow = {
  membershipId: "m1",
  userId: "u1",
  name: "Ravi Kumar",
  email: "ravi@example.com",
  phone: null,
  roles: ["technician"],
  designationId: null,
  designation: null,
  departmentId: null,
  departmentPath: null,
  heads: [],
  pending: false,
  addedAt: "2026-11-01T05:00:00Z",
  firstSignedInAt: "2026-11-02T05:00:00Z",
  isMe: false,
  approval: null,
  standIns: [],
  standingInFor: [],
};

const people: PersonRow[] = [
  base,
  { ...base, membershipId: "m2", name: "Anita Rao", email: "anita@example.com", roles: ["admin"], departmentPath: "Academics", pending: true },
  { ...base, membershipId: "m3", name: "sunita Das", email: "sunita@example.com", roles: ["accounts"], departmentPath: "Accounts" },
];

const run = (q: Record<string, string>) =>
  applyTableParams(people, parseTableParams(q, PEOPLE_TABLE), { searchText: personSearchText, sortValue: personSortValue })
    .rows.map((p) => p.membershipId);

describe("people list", () => {
  it("sorts by name by default, ignoring case", () => {
    expect(run({})).toEqual(["m2", "m1", "m3"]);
  });

  it("searches name, email, role words and department", () => {
    expect(run({ q: "ANITA" })).toEqual(["m2"]);
    expect(run({ q: "technician" })).toEqual(["m1"]);
    expect(run({ q: "accounts" })).toEqual(["m3"]);
  });

  it("puts people without a department last when sorting by department", () => {
    expect(run({ sort: "department", dir: "desc" })).toEqual(["m3", "m2", "m1"]);
    expect(run({ sort: "department", dir: "asc" })).toEqual(["m2", "m3", "m1"]);
  });

  it("sorts by status words", () => {
    expect(run({ sort: "status" })[0]).not.toBe("m2");
    expect(run({ sort: "status", dir: "desc" })[0]).toBe("m2");
  });
});

describe("mergeRoles", () => {
  it("keeps roles the form didn't offer", () => {
    expect(mergeRoles(["technician"], ["admin", "accounts"], ["admin", "technician", "housekeeping", "faculty"])).toEqual([
      "technician",
      "accounts",
    ]);
  });

  it("removes offered roles that were unticked", () => {
    expect(mergeRoles([], ["admin"], ["admin"])).toEqual([]);
  });
});

describe("designations", () => {
  const id = "0b9f7c1e-3c2a-4d5e-9f10-1a2b3c4d5e6f";

  it("is optional: nothing chosen is fine", () => {
    expect(parseDesignationChoice("", "")).toEqual({ choice: { kind: "none" } });
  });

  it("takes one from the list", () => {
    expect(parseDesignationChoice(id, "ignored")).toEqual({ choice: { kind: "existing", id } });
  });

  it("takes a new one, tidied", () => {
    expect(parseDesignationChoice(NEW_DESIGNATION, "  Lab   technician ")).toEqual({ choice: { kind: "new", name: "Lab technician" } });
  });

  it("asks for the new name when it's blank, and refuses a stale value", () => {
    expect(parseDesignationChoice(NEW_DESIGNATION, "  ")).toEqual({ error: "Type the new designation, or choose one from the list." });
    expect(parseDesignationChoice("not-an-id", "")).toEqual({ error: "Choose a designation from the list." });
  });

  it("names are 1 to 80 characters", () => {
    expect(cleanDesignationName(" Assistant  Professor ")).toBe("Assistant Professor");
    expect(designationNameProblem("x".repeat(80))).toBeNull();
    expect(designationNameProblem("x".repeat(81))).toBe("Keep the designation under 80 characters.");
  });

  it("is searchable and sortable", () => {
    const p: PersonRow = { ...base, designationId: id, designation: "Assistant Professor" };
    expect(personSearchText(p)).toContain("Assistant Professor");
    expect(personSortValue(p, "designation")).toBe("Assistant Professor");
    expect(PEOPLE_TABLE.sortable).toContain("designation");
  });
});
