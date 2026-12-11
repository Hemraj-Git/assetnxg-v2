import { describe, expect, it } from "vitest";
import { z } from "zod";
import { NEW, type InventoryLists } from "@/lib/inventory-steps";
import { firstIssueIn, reasonSchema } from "./common";
import { bulkAskSchema, recordPaymentSchema, requestPaymentSchema } from "./payment";
import {
  approvalStepSchema,
  checkWorkSchema,
  decisionSchema,
  inventoryPicksSchema,
  needChangeSchema,
  poChangeSchema,
  poSentSchema,
  procurementRulesSchema,
} from "./procurement-forms";
import { issueSchema, receiptSchema } from "./receipt";
import { requisitionFields } from "./requisition";

// Group 2 of the React Hook Form rollout (procurement): each schema is used
// by its form and by its Server Action, so these are the rules both apply.

type Parseable = { safeParse: (v: unknown) => { success: boolean; error?: { issues: { message: string; path: PropertyKey[] }[] } } };
const ok = (s: Parseable, v: unknown) => s.safeParse(v).success;
const first = (s: Parseable, v: unknown) => s.safeParse(v).error?.issues[0];
const msg = (s: Parseable, v: unknown) => first(s, v)?.message;
const path = (s: Parseable, v: unknown) => first(s, v)?.path.join(".");

describe("reasons and list messages", () => {
  it("a required reason, its own message and limit", () => {
    expect(msg(reasonSchema(true, 300, "Say why it is cancelled."), { reason: "  " })).toBe("Say why it is cancelled.");
    expect(ok(reasonSchema(false), { reason: "" })).toBe(true);
    expect(msg(reasonSchema(false, 5), { reason: "abcdef" })).toBe("Keep it under 5 characters.");
  });

  it("firstIssueIn names the row of a list", () => {
    const s = z.object({ lines: z.array(z.object({ q: z.string().min(1, "Enter how many.") })) });
    const r = s.safeParse({ lines: [{ q: "1" }, { q: "" }] });
    expect(r.success).toBe(false);
    if (!r.success) expect(firstIssueIn(r.error, { lines: "Line" })).toBe("Line 2: Enter how many.");
  });
});

describe("purchase request (desk and phone, saveRequisition)", () => {
  const item = { description: "Multimeter", specs: "", quantity: "2", unit: "nos", estUnitCost: "1500", itemType: "consumable" as const };
  const good = { kind: "goods", title: "Two multimeters", justification: "", neededBy: "", items: [item], urgent: false, urgentBasis: "", urgentImpact: "" };

  it("accepts a plain request", () => {
    expect(ok(requisitionFields, good)).toBe(true);
  });
  it("needs a title and at least one item", () => {
    expect(msg(requisitionFields, { ...good, title: " " })).toBe("Give it a short title.");
    expect(msg(requisitionFields, { ...good, items: [] })).toBe("Add at least one item.");
  });
  it("urgent needs the reason and the impact", () => {
    const r = requisitionFields.safeParse({ ...good, urgent: true });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.path.join("."))).toEqual(["urgentBasis", "urgentImpact"]);
  });
  it("puts an item's problem under its own box", () => {
    expect(path(requisitionFields, { ...good, items: [{ ...item, quantity: "" }] })).toBe("items.0.quantity");
  });
});

describe("approval steps and rules (Admins)", () => {
  const step = { label: "Accounts", approverKind: "role", roles: ["accounts"], amountFrom: "", amountTo: "" };
  it("a role step needs a role", () => {
    expect(ok(approvalStepSchema, step)).toBe(true);
    expect(path(approvalStepSchema, { ...step, roles: [] })).toBe("roles");
    expect(ok(approvalStepSchema, { ...step, approverKind: "department_head", roles: [] })).toBe(true);
  });
  it("amounts: numbers, 'up to' above 'above'", () => {
    expect(ok(approvalStepSchema, { ...step, amountFrom: "1,00,000", amountTo: "5,00,000" })).toBe(true);
    expect(path(approvalStepSchema, { ...step, amountFrom: "lots" })).toBe("amountFrom");
    expect(msg(approvalStepSchema, { ...step, amountFrom: "500", amountTo: "500" })).toBe('"Up to" must be more than "above".');
    expect(msg(approvalStepSchema, { ...step, amountTo: "0" })).toBe('"Up to" must be more than 0, or left blank.');
  });

  const rules = { minQuotes: "3", reminderDays: "2", onePerPerson: true, includesTax: false, poPrefix: "", poEnding: "", poAddress: "", poTerms: "", poCopies: [] };
  it("rules: limits and the PO number parts", () => {
    expect(ok(procurementRulesSchema, rules)).toBe(true);
    expect(msg(procurementRulesSchema, { ...rules, minQuotes: "0" })).toBe("Minimum quotations: 1 to 10.");
    expect(msg(procurementRulesSchema, { ...rules, reminderDays: "31" })).toBe("Reminder days: 0 (none) to 30.");
    expect(ok(procurementRulesSchema, { ...rules, poPrefix: "SOMSQP-PRO-01-FL5-PO", poEnding: "v1" })).toBe(true);
    expect(path(procurementRulesSchema, { ...rules, poPrefix: "PO--1" })).toBe("poPrefix");
    expect(path(procurementRulesSchema, { ...rules, poEnding: "v 1" })).toBe("poEnding");
  });
});

describe("goods received (dialog and saveReceipt)", () => {
  const line = { poItemId: "p1", received: "10", accepted: "10", rejected: "", condition: "", isEquipment: false, warrantyUntil: "" };
  const good = { receivedOn: "05-12-2026", deliveryNoteNo: "DC-12", notes: "", lines: [line] };

  it("accepts a full delivery", () => {
    expect(ok(receiptSchema(), good)).toBe(true);
  });
  it("needs the challan number and something received", () => {
    expect(msg(receiptSchema(), { ...good, deliveryNoteNo: "" })).toBe("Enter the delivery note (challan) number.");
    expect(msg(receiptSchema(), { ...good, lines: [{ ...line, received: "", accepted: "" }] })).toBe("Enter what was received on at least one line.");
  });
  it("accepted and rejected add up, rejection needs a reason", () => {
    expect(path(receiptSchema(), { ...good, lines: [{ ...line, accepted: "8" }] })).toBe("lines.0.accepted");
    expect(path(receiptSchema(), { ...good, lines: [{ ...line, accepted: "8", rejected: "2" }] })).toBe("lines.0.condition");
    expect(ok(receiptSchema(), { ...good, lines: [{ ...line, accepted: "8", rejected: "2", condition: "Two cracked" }] })).toBe(true);
    expect(ok(receiptSchema(), { ...good, lines: [{ ...line, received: "0.3", accepted: "0.1", rejected: "0.2", condition: "Spilt" }] })).toBe(true);
  });
  it("assets are whole units; the warranty can't end before arrival", () => {
    expect(msg(receiptSchema(), { ...good, lines: [{ ...line, isEquipment: true, received: "1.5", accepted: "1.5" }] })).toBe("Assets are counted in whole units.");
    expect(path(receiptSchema(), { ...good, lines: [{ ...line, warrantyUntil: "04-12-2026" }] })).toBe("lines.0.warrantyUntil");
  });
  it("not more accepted than is still due, when the form knows it", () => {
    expect(ok(receiptSchema([20]), good)).toBe(true);
    expect(msg(receiptSchema([6]), good)).toBe("More accepted than is still due (6).");
  });
  it("issue: numbers, up to what is left, at least one", () => {
    const issue = { lines: [{ requisitionItemId: "r1", quantity: "2" }], note: "" };
    expect(ok(issueSchema([5]), issue)).toBe(true);
    expect(msg(issueSchema([1]), issue)).toBe("Up to 1.");
    expect(msg(issueSchema(), { ...issue, lines: [{ requisitionItemId: "r1", quantity: "0" }] })).toBe("Enter how many you are giving on at least one item.");
    expect(path(issueSchema(), { ...issue, lines: [{ requisitionItemId: "r1", quantity: "two" }] })).toBe("lines.0.quantity");
  });
});

describe("add to the inventory, one item at a time", () => {
  const lists: InventoryLists = {
    categories: [{ id: "c1", name: "IT" }],
    subCategories: [{ id: "s1", name: "Printers", categoryId: "c1", fields: [] }],
    items: [{ id: "x1", label: "Toner 88A", subCategoryId: "s1", quantity: 4, specValues: {} }],
  };
  const pick = { categoryId: "c1", subCategoryId: "s1", spareId: "x1", newName: "", spec: {}, later: false };
  it("each item not left for later needs its place", () => {
    expect(ok(inventoryPicksSchema(lists), { picks: [pick] })).toBe(true);
    expect(msg(inventoryPicksSchema(lists), { picks: [{ ...pick, categoryId: "" }] })).toBe("Choose the category.");
    expect(ok(inventoryPicksSchema(lists), { picks: [{ ...pick, categoryId: "", later: true }] })).toBe(true);
    expect(msg(inventoryPicksSchema(lists), { picks: [{ ...pick, spareId: NEW, newName: " " }] })).toBe("Enter the item's name in the inventory.");
  });
});

describe("purchase orders and decisions", () => {
  it("PO change: a real date, text limits", () => {
    expect(ok(poChangeSchema, { deliverBy: "", address: "", terms: "", notes: "" })).toBe(true);
    expect(msg(poChangeSchema, { deliverBy: "31-02-2026", address: "", terms: "", notes: "" })).toBe("Enter the delivery date as DD-MM-YYYY.");
    expect(msg(poSentSchema, { sentTo: " " })).toBe("Say who it was sent to, e.g. the vendor's email.");
  });
  it("remarks are needed to send back or reject, not to approve", () => {
    expect(ok(decisionSchema, { decision: "approve", remarks: "" })).toBe(true);
    expect(path(decisionSchema, { decision: "send_back", remarks: "" })).toBe("remarks");
    expect(path(decisionSchema, { decision: "reject", remarks: " " })).toBe("remarks");
  });
  it("the HOD's item changes: something changed, and why", () => {
    const items = [{ id: "i1", quantity: 2, description: "Chair", specs: null, itemType: "asset" }];
    const s = needChangeSchema(items, "Asha");
    expect(msg(s, { drafts: [{ quantity: "2", description: "Chair", specs: "" }], reason: "" })).toBe("Change something first, or approve it as it is.");
    expect(msg(s, { drafts: [{ quantity: "3", description: "Chair", specs: "" }], reason: "" })).toBe("Say why, so Asha knows.");
    expect(msg(s, { drafts: [{ quantity: "2.5", description: "Chair", specs: "" }], reason: "More" })).toBe("Assets are whole units.");
    expect(ok(s, { drafts: [{ quantity: "3", description: "Chair", specs: "" }], reason: "One more joining" })).toBe(true);
  });
  it("checking a service: not satisfactory needs what is wrong", () => {
    expect(ok(checkWorkSchema, { decision: "done", remarks: "", rating: null })).toBe(true);
    expect(msg(checkWorkSchema, { decision: "not_satisfactory", remarks: "", rating: 2 })).toBe("Say what is wrong.");
    expect(ok(checkWorkSchema, { decision: "done", remarks: "", rating: 6 })).toBe(false);
  });
});

describe("payments", () => {
  it("ask for no more than is left", () => {
    const v = { amount: "5,000", invoiceNo: "", invoiceDate: "", remarks: "" };
    expect(ok(requestPaymentSchema(10000), v)).toBe(true);
    expect(ok(requestPaymentSchema(4000), v)).toBe(false);
  });
  it("record: reference unless cash; TDS not above the amount", () => {
    const v = { paidOn: "05-12-2026", mode: "cash", gross: "1000", tds: "", reference: "", remarks: "" };
    expect(ok(recordPaymentSchema(1000), v)).toBe(true);
    expect(path(recordPaymentSchema(1000), { ...v, mode: "neft_rtgs" })).toBe("reference");
    expect(path(recordPaymentSchema(1000), { ...v, tds: "1200" })).toBe("tds");
  });
  it("bulk ask: invoice details per part", () => {
    expect(ok(bulkAskSchema, { rows: { a: { invoiceNo: "INV-1", invoiceDate: "05-12-2026" } }, remarks: "" })).toBe(true);
    expect(path(bulkAskSchema, { rows: { a: { invoiceNo: "", invoiceDate: "5/12" } }, remarks: "" })).toBe("rows.a.invoiceDate");
  });
});
