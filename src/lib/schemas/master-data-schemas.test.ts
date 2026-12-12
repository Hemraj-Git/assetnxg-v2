import { describe, expect, it } from "vitest";
import { categorySchema, subCategorySchema } from "./category";
import { contractSchema, reminderDaysSchema } from "./contract";
import { documentSchema } from "./document";
import { buildingSchema, campusSchema, roomSchema, roomTypeSchema } from "./location";
import { departmentSchema, designationSchema, editPersonSchema, headSchema, inviteSchema, standInSchema } from "./people";
import { blankBank, vendorSchema } from "./vendor";

// Group 4 of the React Hook Form rollout: master data. Each schema is used
// by its dialog and by its action.

type Parseable = { safeParse: (v: unknown) => { success: boolean; error?: { issues: { message: string; path: PropertyKey[] }[] } } };
const ok = (s: Parseable, v: unknown) => s.safeParse(v).success;
const first = (s: Parseable, v: unknown) => s.safeParse(v).error?.issues[0];
const msg = (s: Parseable, v: unknown) => first(s, v)?.message;
const path = (s: Parseable, v: unknown) => first(s, v)?.path.join(".");

describe("categories", () => {
  it("names and descriptions", () => {
    expect(ok(categorySchema(), { name: "Electrical", description: "" })).toBe(true);
    expect(msg(categorySchema("sub-category"), { name: " ", description: "" })).toBe("Enter the sub-category's name.");
  });
  it("sub-category fields: named, no two alike, short units", () => {
    const f = { key: "f_1", label: "Capacity", type: "number", unit: "kVA", required: true };
    const base = { name: "Split AC", description: "", slaPriority: "", templateIds: [] };
    expect(ok(subCategorySchema, { ...base, fields: [f] })).toBe(true);
    expect(path(subCategorySchema, { ...base, fields: [{ ...f, label: "" }] })).toBe("fields.0.label");
    expect(msg(subCategorySchema, { ...base, fields: [f, { ...f, key: "f_2", label: "capacity" }] })).toBe("Two fields are called “capacity”. Give each field its own name.");
    expect(path(subCategorySchema, { ...base, fields: [{ ...f, unit: "x".repeat(21) }] })).toBe("fields.0.unit");
  });
});

describe("places", () => {
  it("campus, building, room, room type", () => {
    expect(msg(campusSchema, { name: "", address: "" })).toBe("Enter the campus's name.");
    expect(msg(buildingSchema, { name: "Block A", campusId: "", totalFloors: "" })).toBe("Choose the campus.");
    expect(path(buildingSchema, { name: "Block A", campusId: "c", totalFloors: "201" })).toBe("totalFloors");
    const room = { name: "Lab 1", buildingId: "b", roomTypeId: "", floor: "", areaSqft: "1,200", status: "available", isReservable: true };
    expect(ok(roomSchema, room)).toBe(true);
    expect(path(roomSchema, { ...room, areaSqft: "big" })).toBe("areaSqft");
    expect(msg(roomTypeSchema, { name: "" })).toBe("Enter the room type.");
  });
});

describe("vendors", () => {
  const vendor = { name: "Cool Air", contactPerson: "", phone: "+91 98450 12345", email: "", address: "", gstin: "", altPhone: "", categoryIds: [] };
  it("contact details", () => {
    expect(ok(vendorSchema, vendor)).toBe(true);
    expect(path(vendorSchema, { ...vendor, email: "not-an-email" })).toBe("email");
    expect(msg(vendorSchema, { ...vendor, gstin: "29ABC" })).toBe("A GSTIN is 15 letters and digits.");
    expect(ok(vendorSchema, { ...vendor, gstin: "29abcde1234f1z5" })).toBe(true);
    expect(path(vendorSchema, { ...vendor, phone: "call me" })).toBe("phone");
  });
  it("bank details: an account needs its name, number and IFSC", () => {
    expect(ok(vendorSchema, { ...vendor, bank: blankBank })).toBe(true);
    expect(path(vendorSchema, { ...vendor, bank: { ...blankBank, accountNumber: "123456789" } })).toBe("bank.accountName");
    expect(path(vendorSchema, { ...vendor, bank: { ...blankBank, accountName: "Cool Air", accountNumber: "123456789", ifsc: "SBIN123" } })).toBe("bank.ifsc");
  });
});

describe("people", () => {
  const invite = { email: "asha@example.org", fullName: "Asha", phone: "", designationId: "", newDesignation: "", departmentId: "", roles: ["technician"] };
  it("add a person: email, name, at least one role, a new designation typed", () => {
    expect(ok(inviteSchema, invite)).toBe(true);
    expect(path(inviteSchema, { ...invite, email: "asha" })).toBe("email");
    expect(msg(inviteSchema, { ...invite, roles: [] })).toBe("Choose at least one role.");
    expect(path(inviteSchema, { ...invite, designationId: "new", newDesignation: "" })).toBe("newDesignation");
  });
  it("edit: your own roles aren't checked", () => {
    const v = { designationId: "", newDesignation: "", departmentId: "", roles: [] };
    expect(ok(editPersonSchema(true), v)).toBe(true);
    expect(ok(editPersonSchema(false), v)).toBe(false);
  });
  it("stand-in: who, and a sensible period", () => {
    const s = { toUserId: "u", startsOn: "10-12-2026", endsOn: "20-12-2026", reason: "" };
    expect(ok(standInSchema("2026-12-12"), s)).toBe(true);
    expect(msg(standInSchema(), { ...s, endsOn: "09-12-2026" })).toBe("The last day is before the first day.");
    expect(msg(standInSchema("2026-12-12"), { ...s, endsOn: "11-12-2026" })).toBe("The last day has already passed.");
    expect(msg(standInSchema(), { ...s, toUserId: "" })).toBe("Choose who stands in.");
  });
  it("designation, department, head", () => {
    expect(msg(designationSchema, { name: "  " })).toBe("Enter the designation.");
    expect(msg(departmentSchema, { name: "", description: "", parentId: "", headUserId: "" })).toBe("Enter the department's name.");
    expect(msg(headSchema, { departmentId: "" })).toBe("Choose a department.");
  });
});

describe("contracts and documents", () => {
  const c = { kind: "amc", vendorId: "v", startsOn: "01-01-2027", endsOn: "31-12-2027", contractNo: "", cost: "", coverage: "", assetIds: ["a"] };
  it("an AMC needs its vendor, dates in order, assets", () => {
    expect(ok(contractSchema, c)).toBe(true);
    expect(path(contractSchema, { ...c, vendorId: "" })).toBe("vendorId");
    expect(ok(contractSchema, { ...c, kind: "warranty", vendorId: "" })).toBe(true);
    expect(msg(contractSchema, { ...c, endsOn: "31-12-2026" })).toBe("The contract ends before it starts.");
    expect(msg(contractSchema, { ...c, assetIds: [] })).toBe("Choose at least one asset the contract covers.");
  });
  it("reminder days", () => {
    expect(ok(reminderDaysSchema, { days: "30, 7, 0" })).toBe(true);
    expect(ok(reminderDaysSchema, { days: "soon" })).toBe(false);
  });
  it("a new document needs its file; an edit doesn't", () => {
    const d = { title: "Invoice", docType: "invoice", assetIds: [], contractIds: [], spareIds: [], filePath: "", fileName: "" };
    expect(msg(documentSchema(true), d)).toBe("Choose the file to upload.");
    expect(ok(documentSchema(false), d)).toBe(true);
    expect(msg(documentSchema(false), { ...d, title: "" })).toBe("Give the document a title.");
  });
});
