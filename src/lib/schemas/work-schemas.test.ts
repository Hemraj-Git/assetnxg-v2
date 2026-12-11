import { describe, expect, it } from "vitest";
import { assignInspectionSchema, conductSchema, createInspectionSchema } from "./inspection";
import { editRepairSchema, returnRepairSchema, sendRepairSchema } from "./repair";
import { fieldRequestSchema, makeJobSchema, raiseRequestSchema, slaHoursSchema } from "./request";
import { bookSchema, cancelBookingSchema } from "./reservation";
import { assignSchema, createWorkSchema, editWorkSchema, resolveSchema, startScheduleSchema } from "./work";

// Group 5 of the React Hook Form rollout: work orders, schedules,
// inspections, service requests, outside repairs and room bookings.

type Parseable = { safeParse: (v: unknown) => { success: boolean; error?: { issues: { message: string; path: PropertyKey[] }[] } } };
const ok = (s: Parseable, v: unknown) => s.safeParse(v).success;
const first = (s: Parseable, v: unknown) => s.safeParse(v).error?.issues[0];
const msg = (s: Parseable, v: unknown) => first(s, v)?.message;
const path = (s: Parseable, v: unknown) => first(s, v)?.path.join(".");

describe("work orders", () => {
  const job = { kind: "corrective", title: "AC not cooling", priority: "high", dueOn: "15-12-2026", issueLogged: "", instructions: "", assetId: "a", buildingId: "", roomId: "", assignedTo: "", templateId: "" };
  it("create: a title, and an asset or a room (cleaning: a room)", () => {
    expect(ok(createWorkSchema, job)).toBe(true);
    expect(msg(createWorkSchema, { ...job, title: "" })).toBe("Give the job a short title.");
    expect(path(createWorkSchema, { ...job, assetId: "" })).toBe("assetId");
    expect(ok(createWorkSchema, { ...job, assetId: "", roomId: "r" })).toBe(true);
    expect(msg(createWorkSchema, { ...job, kind: "housekeeping", roomId: "" })).toBe("Choose the room to clean.");
    expect(path(createWorkSchema, { ...job, dueOn: "31-02-2026" })).toBe("dueOn");
  });
  it("edit, resolve, assign", () => {
    expect(ok(editWorkSchema, { title: "X", priority: "low", dueOn: "01-01-2027", issueLogged: "", instructions: "" })).toBe(true);
    expect(msg(resolveSchema, { diagnosis: "", solution: " ", parts: "" })).toBe("Say what was done to fix it.");
    expect(ok(resolveSchema, { diagnosis: "", solution: "Gas refilled", parts: "R32 gas × 1\nCapacitor × 2" })).toBe(true);
    expect(path(resolveSchema, { diagnosis: "", solution: "Done", parts: "Gasket × 0" })).toBe("parts");
    expect(msg(assignSchema, { assignedTo: "" })).toBe("Choose someone from the list.");
  });
  it("start schedules: assets ticked; a picked date within the window", () => {
    const s = startScheduleSchema("2026-12-12");
    expect(ok(s, { templateId: "t", assetIds: ["a"], when: "today", picked: "" })).toBe(true);
    expect(msg(s, { templateId: "t", assetIds: [], when: "today", picked: "" })).toBe("Tick at least one asset.");
    expect(path(s, { templateId: "t", assetIds: ["a"], when: "pick", picked: "01-12-2026" })).toBe("picked");
    expect(ok(s, { templateId: "t", assetIds: ["a"], when: "pick", picked: "20-12-2026" })).toBe(true);
  });
});

describe("inspections", () => {
  const i = { templateId: "t", assetId: "", buildingId: "", roomId: "r", dueOn: "12-12-2026", assignedTo: "", title: "", instructions: "" };
  it("create: a checklist, an asset or a room", () => {
    expect(ok(createInspectionSchema, i)).toBe(true);
    expect(msg(createInspectionSchema, { ...i, templateId: "" })).toBe("Choose the inspection checklist.");
    expect(path(createInspectionSchema, { ...i, roomId: "" })).toBe("assetId");
  });
  it("assign and conduct", () => {
    expect(msg(assignInspectionSchema, { assignedTo: "", instructions: "" })).toBe("Choose someone from the list.");
    expect(ok(conductSchema, { answers: { c1: { value: "fail", remarks: "Rust" } }, remarks: "" })).toBe(true);
    expect(path(conductSchema, { answers: { c1: { value: "fail", remarks: "x".repeat(501) } }, remarks: "" })).toBe("answers.c1.remarks");
  });
});

describe("service requests", () => {
  const r = { kind: "maintenance", buildingId: "b", roomId: "r", assetId: "", priority: "medium", title: "", description: "AC leaking" };
  it("raise: the room, what's wrong, equipment when the room has some", () => {
    expect(ok(raiseRequestSchema(), r)).toBe(true);
    expect(msg(raiseRequestSchema(), { ...r, roomId: "" })).toBe("Choose the room.");
    expect(msg(raiseRequestSchema(), { ...r, description: " " })).toBe("Describe the problem.");
    expect(path(raiseRequestSchema(() => true), r)).toBe("assetId");
    expect(ok(raiseRequestSchema(() => true), { ...r, kind: "housekeeping" })).toBe(true);
  });
  it("make a job, SLA hours", () => {
    expect(ok(makeJobSchema, { assignedTo: "", dueOn: "", instructions: "" })).toBe(true);
    expect(path(makeJobSchema, { assignedTo: "", dueOn: "tomorrow", instructions: "" })).toBe("dueOn");
    expect(ok(slaHoursSchema, { critical: "4", high: "12", medium: "24", low: "48" })).toBe(true);
    expect(path(slaHoursSchema, { critical: "4", high: "soon", medium: "24", low: "48" })).toBe("high");
  });
  it("report a problem (desk and phone): photos still uploading stop it", () => {
    const v = { kind: "maintenance", roomId: "r", assetId: "room", priority: "medium", title: "", description: "Fan" };
    expect(ok(fieldRequestSchema(), v)).toBe(true);
    expect(path(fieldRequestSchema(() => ({ roomHasEquipment: false, uploading: 1, failed: 0 })), v)).toBe("root.photos");
    expect(path(fieldRequestSchema(() => ({ roomHasEquipment: true, uploading: 0, failed: 0 })), { ...v, assetId: "" })).toBe("assetId");
  });
});

describe("outside repairs", () => {
  const s = {
    workOrderId: "w",
    scope: "component",
    componentName: "Compressor",
    fault: "",
    vendorId: "v",
    sentBy: "technician",
    sentOn: "10-12-2026",
    expectedBackOn: "17-12-2026",
    dispatchRef: "",
    vendorRef: "",
    estimatedCost: "3,200.50",
  };
  it("send: the part, the vendor, dates in order, a number for the cost", () => {
    expect(ok(sendRepairSchema, s)).toBe(true);
    expect(msg(sendRepairSchema, { ...s, componentName: "" })).toBe("Name the part that was sent.");
    expect(ok(sendRepairSchema, { ...s, scope: "complete_asset", componentName: "" })).toBe(true);
    expect(msg(sendRepairSchema, { ...s, expectedBackOn: "09-12-2026" })).toBe("It can't be expected back before it was sent.");
    expect(path(sendRepairSchema, { ...s, estimatedCost: "about 3k" })).toBe("estimatedCost");
  });
  it("edit and return", () => {
    expect(ok(editRepairSchema, { expectedBackOn: "20-12-2026", dispatchRef: "", vendorRef: "", estimatedCost: "" })).toBe(true);
    expect(msg(returnRepairSchema, { returnedOn: "12-12-2026", outcome: "", actualCost: "", vendorRef: "", returnRemarks: "" })).toBe("Choose the outcome.");
  });
});

describe("room bookings", () => {
  const b = { roomId: "r", purpose: "Guest lecture", bookedFor: "", departmentId: "", from: "15-12-2026", to: "", weekdays: [], slots: [10, 11] };
  it("a room, a purpose, at least one hour, a sensible range", () => {
    expect(ok(bookSchema, b)).toBe(true);
    expect(msg(bookSchema, { ...b, purpose: "" })).toBe("Say what the room is booked for.");
    expect(msg(bookSchema, { ...b, slots: [] })).toBe("Choose at least one hour.");
    expect(msg(bookSchema, { ...b, to: "14-12-2026" })).toBe("The last date is before the first.");
  });
  it("cancel needs the reason", () => {
    expect(msg(cancelBookingSchema, { reason: "", whole: false })).toBe("Say why the booking is cancelled.");
  });
});
