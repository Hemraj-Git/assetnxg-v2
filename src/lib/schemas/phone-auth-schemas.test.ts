import { describe, expect, it } from "vitest";
import { changePasswordSchema, guestSchema, newPasswordSchema, resetRequestSchema, signInSchema } from "./auth";
import { clientDetailsSchema, inviteAdminSchema, newClientSchema } from "./console";
import { checkInSchema, fieldInspectionSchema } from "./field";
import { fieldJobSchema, fieldVendorSchema, partSchema } from "./field-job";
import { expectedBackSchema } from "./repair";

// Group 6 of the React Hook Form rollout: the phone's job, inspection and
// room screens, sign-in and passwords, and the console.

type Parseable = { safeParse: (v: unknown) => { success: boolean; error?: { issues: { message: string; path: PropertyKey[] }[] } } };
const ok = (s: Parseable, v: unknown) => s.safeParse(v).success;
const first = (s: Parseable, v: unknown) => s.safeParse(v).error?.issues[0];
const msg = (s: Parseable, v: unknown) => first(s, v)?.message;
const path = (s: Parseable, v: unknown) => first(s, v)?.path.join(".");

describe("sign-in, guests, passwords", () => {
  it("sign in: an email and a password", () => {
    expect(ok(signInSchema, { email: "asha@example.org", password: "x" })).toBe(true);
    expect(msg(signInSchema, { email: "", password: "x" })).toBe("Enter your email.");
    expect(msg(signInSchema, { email: "asha", password: "x" })).toBe("Enter a valid email address.");
    expect(msg(signInSchema, { email: "asha@example.org", password: "" })).toBe("Enter your password.");
  });
  it("guest: a real email and a mobile number", () => {
    expect(ok(guestSchema, { name: "", email: "v@example.org", phone: "+91 98450 12345" })).toBe(true);
    expect(path(guestSchema, { name: "", email: "v@example.org", phone: "123" })).toBe("phone");
    expect(ok(resetRequestSchema, { email: "nope" })).toBe(false);
  });
  it("a new password meets the points and is typed twice", () => {
    const s = newPasswordSchema({ email: "asha.k@example.org", name: "Asha Kumar" });
    expect(ok(s, { password: "Tide-9pool", confirm: "Tide-9pool" })).toBe(true);
    expect(path(s, { password: "short", confirm: "short" })).toBe("password");
    expect(path(s, { password: "Asha-9pool", confirm: "Asha-9pool" })).toBe("password");
    expect(msg(s, { password: "Tide-9pool", confirm: "Tide-9poo" })).toBe("The two passwords don't match.");
  });
  it("changing: the current one, and a different new one", () => {
    const s = changePasswordSchema({ email: "asha@example.org" });
    expect(path(s, { current: "", password: "Tide-9pool", confirm: "Tide-9pool" })).toBe("current");
    expect(msg(s, { current: "Tide-9pool", password: "Tide-9pool", confirm: "Tide-9pool" })).toBe("Choose a password different from your current one.");
    expect(ok(s, { current: "Old-1pass", password: "Tide-9pool", confirm: "Tide-9pool" })).toBe(true);
  });
});

describe("console", () => {
  const d = { name: "School of Maritime Studies", shortName: "SoMS", locale: "en-IN", currency: "INR", timeZone: "Asia/Kolkata" };
  it("details, a new client's address, an Admin's email", () => {
    expect(ok(clientDetailsSchema, d)).toBe(true);
    expect(msg(clientDetailsSchema, { ...d, shortName: "" })).toBe("Enter a short name.");
    expect(ok(newClientSchema, { ...d, slug: "soms", modules: [], adminEmail: "" })).toBe(true);
    expect(path(newClientSchema, { ...d, slug: "Not Valid", modules: [], adminEmail: "" })).toBe("slug");
    expect(path(newClientSchema, { ...d, slug: "soms", modules: [], adminEmail: "x" })).toBe("adminEmail");
    expect(ok(inviteAdminSchema, { email: "admin@client.edu" })).toBe(true);
  });
});

describe("phone screens", () => {
  const ctx = { kind: "corrective" as const, startPhoto: "p", completionPhoto: "", uploading: 0, failed: 0, stillOut: null, intent: "complete" as const };
  const job = { doneBy: "in_house", responses: {}, remarks: "", diagnosis: "", solution: "", parts: [], vendorId: "", ticket: "", engineer: "", engineerPhone: "", visitDate: "", cost: "", vendorRemarks: "" };
  it("a job: what stops completing it", () => {
    expect(ok(fieldJobSchema(() => ({ ...ctx, intent: "progress" })), job)).toBe(true);
    const r = fieldJobSchema(() => ctx).safeParse(job);
    expect(r.error?.issues.map((i) => i.path[0])).toEqual(["solution", "completionPhoto"]);
    expect(path(fieldJobSchema(() => ({ ...ctx, intent: "progress" })), { ...job, doneBy: "vendor" })).toBe("vendorId");
  });
  it("parts, vendors added in the field, the expected date", () => {
    expect(msg(partSchema, { name: "", qty: "1", notes: "" })).toBe("Enter the part's name.");
    expect(path(partSchema, { name: "Filter", qty: "0", notes: "" })).toBe("qty");
    expect(msg(fieldVendorSchema, { name: "CoolFix", phone: "", contact: "" })).toBe("Enter a phone number.");
    expect(ok(expectedBackSchema, { expectedBackOn: "20-12-2026" })).toBe(true);
  });
  it("check-in: a purpose; Other needs the details", () => {
    expect(ok(checkInSchema, { choice: "Meeting", details: "" })).toBe(true);
    expect(path(checkInSchema, { choice: "", details: "" })).toBe("choice");
    expect(msg(checkInSchema, { choice: "Other", details: "" })).toBe("Say what the visit is for.");
  });
  it("an inspection: photos, answers, fails explained", () => {
    const items = [{ key: "c1", text: "Pressure", mandatory: true, photoRequired: false, instructions: null }];
    const s = (photos: boolean) => fieldInspectionSchema(() => ({ items, photos: {}, startPhoto: photos, endPhoto: photos, uploading: 0, failed: 0 }));
    expect(ok(s(true), { answers: { c1: { value: "pass" } }, remarks: "" })).toBe(true);
    expect(path(s(false), { answers: { c1: { value: "pass" } }, remarks: "" })).toBe("start");
    expect(path(s(true), { answers: { c1: { value: "fail", remarks: "" } }, remarks: "" })).toBe("c1");
  });
});
