import { describe, expect, it } from "vitest";
import { itemChange, itemProblemText, journeyAt, myTasks, purchaseJourney, startSection, stoppedAtOf, whoIsNext, type TaskInput, type WhoInput } from "./purchase-file";

const states = (i: Parameters<typeof purchaseJourney>[0]) => purchaseJourney(i).map((s) => `${s.key}:${s.state}`).join(" ");

describe("journey", () => {
  const base = { kind: "goods" as const, urgent: false, poStatus: null, showPayments: true };

  it("walks the seven steps by status", () => {
    expect(journeyAt({ ...base, status: "submitted" })).toBe("request");
    expect(journeyAt({ ...base, status: "selection_pending" })).toBe("quotations");
    expect(journeyAt({ ...base, status: "spend_pending" })).toBe("approval");
    expect(journeyAt({ ...base, status: "approved" })).toBe("order");
    expect(journeyAt({ ...base, status: "ordered", poStatus: "pending_approval" })).toBe("order");
    expect(journeyAt({ ...base, status: "ordered", poStatus: "acknowledged" })).toBe("delivery");
    expect(journeyAt({ ...base, status: "ordered", poStatus: "received" })).toBe("delivery");
  });

  it("waits on payment after completion until the PO closes", () => {
    expect(journeyAt({ ...base, status: "completed", poStatus: "received" })).toBe("payment");
    expect(journeyAt({ ...base, status: "completed", poStatus: "closed" })).toBe("all");
    expect(states({ ...base, status: "completed", poStatus: "closed" })).not.toContain("current");
  });

  it("leaves Payment out for requesters and HODs: completion is the end", () => {
    const steps = purchaseJourney({ ...base, showPayments: false, status: "completed", poStatus: "received" });
    expect(steps.map((s) => s.key)).toEqual(["request", "quotations", "approval", "order", "delivery", "done"]);
    expect(steps.every((s) => s.state === "done")).toBe(true);
  });

  it("names the urgent and service variants", () => {
    const steps = purchaseJourney({ ...base, urgent: true, kind: "service", status: "need_approved" });
    expect(steps[1]).toMatchObject({ label: "Vendor", state: "current" });
    expect(steps[4].label).toBe("Work check");
  });

  it("stops where a rejected request stopped", () => {
    expect(states({ ...base, status: "rejected", stoppedAt: "approval" })).toBe(
      "request:done quotations:done approval:stopped order:todo delivery:todo payment:todo done:todo",
    );
    expect(journeyAt({ ...base, status: "cancelled" })).toBe("request");
  });
});

describe("who has it now", () => {
  const w: WhoInput = {
    status: "ordered",
    poStatus: "acknowledged",
    kind: "goods",
    urgent: false,
    currentStep: null,
    requesterName: "Arjun Nair",
    hasDraftReceipt: false,
    toStock: 0,
    toIssue: 0,
    serviceCheck: null,
    documentsPending: 0,
    expectedOn: "20-12-2026",
  };
  it("speaks in plain words for each step", () => {
    expect(whoIsNext({ ...w, status: "spend_pending", poStatus: null, currentStep: "Dean" })).toBe("Waiting for Dean.");
    expect(whoIsNext({ ...w, status: "selection_pending", poStatus: null, currentStep: "Select a quotation (Head of department)" })).toBe(
      "Waiting for Head of department to select a quotation.",
    );
    expect(whoIsNext({ ...w, status: "need_approved", poStatus: null, urgent: true })).toBe("With the Procurement Manager, to choose the vendor.");
    expect(whoIsNext({ ...w, poStatus: "pending_approval" })).toBe("Waiting for Accounts to approve the purchase order.");
    expect(whoIsNext({ ...w, status: "approved", poStatus: "pending_approval" })).toBe("Waiting for Accounts to approve the purchase order.");
    expect(whoIsNext({ ...w, status: "approved", poStatus: null })).toBe("With the Procurement Manager, to write the purchase order.");
    expect(whoIsNext(w)).toBe("With the vendor: expected by 20-12-2026.");
    expect(whoIsNext({ ...w, hasDraftReceipt: true })).toBe("A delivery is waiting to be marked received.");
    expect(whoIsNext({ ...w, toIssue: 4 })).toBe("Ready to issue to Arjun Nair.");
    expect(whoIsNext({ ...w, kind: "service", serviceCheck: "waiting" })).toBe("Waiting for Arjun Nair to check the work.");
    expect(whoIsNext({ ...w, status: "completed", poStatus: "received" })).toBe("Completed. The purchase order stays open until it is paid.");
  });
});

describe("my tasks", () => {
  const t: TaskInput = {
    status: "ordered",
    mine: false,
    myStage: null,
    roleStep: null,
    kind: "goods",
    requesterName: "Arjun Nair",
    poStatus: "acknowledged",
    isPm: false,
    canAct: true,
    poMyApproval: false,
    hasDraftReceipt: false,
    toReceive: true,
    toStock: 0,
    toIssue: 0,
    serviceCheck: null,
    documentsPending: 0,
    toRegisterMine: 0,
    partsToAsk: 0,
    paymentsToApprove: 0,
    paymentsToPay: 0,
    rateDue: false,
  };
  const keys = (x: Partial<TaskInput>) => myTasks({ ...t, ...x }).map((k) => k.key);

  it("puts what can be done now before waiting on the vendor", () => {
    expect(keys({ poStatus: "part_received", hasDraftReceipt: true, toStock: 2, toIssue: 1, documentsPending: 1 })).toEqual(["mark_received", "stock", "issue", "documents"]);
    // Documents come with the goods: not asked for before anything arrives.
    expect(keys({ documentsPending: 1 })).toEqual(["receive"]);
    // The Manager asks for a due payment before doing the store work.
    expect(keys({ poStatus: "received", isPm: true, toReceive: false, toStock: 1, partsToAsk: 1 })).toEqual(["ask_payment", "stock"]);
    expect(keys({})).toEqual(["receive"]);
    expect(startSection(myTasks({ ...t }), "delivery")).toBe("delivery");
  });

  it("gives approvers and requesters their own step", () => {
    expect(keys({ status: "submitted", poStatus: null, canAct: false, myStage: "need" })).toEqual(["decide_need"]);
    expect(keys({ status: "returned", poStatus: null, canAct: false, mine: true })).toEqual(["send_draft"]);
    expect(myTasks({ ...t, status: "draft", poStatus: null, canAct: false, mine: true })[0].title).toBe("Your draft: send it for approval");
    expect(keys({ status: "need_approved", poStatus: null, roleStep: { key: "collect", label: "Collect quotations (1 of 2)" } })).toEqual(["quotes"]);
    expect(myTasks({ ...t, status: "need_approved", poStatus: null, roleStep: { key: "collect", label: "Collect quotations (1 of 2)" } })[0].title).toBe(
      "Your turn: collect quotations (1 of 2)",
    );
  });

  it("walks the purchase order", () => {
    expect(keys({ poStatus: "draft", isPm: true })).toEqual(["po_submit"]);
    expect(keys({ poStatus: "pending_approval", canAct: false, poMyApproval: true })).toEqual(["po_approve"]);
    expect(keys({ poStatus: "approved" })).toEqual(["po_send"]);
  });

  it("covers services, payments and the rating", () => {
    expect(keys({ kind: "service", serviceCheck: "done" })).toEqual(["service_mark"]);
    expect(keys({ kind: "service", serviceCheck: null })).toEqual(["service_ask"]);
    expect(keys({ kind: "service", canAct: false, mine: true, serviceCheck: "waiting" })).toEqual(["check_work"]);
    expect(keys({ canAct: false, toReceive: false, paymentsToApprove: 2 })[0]).toBe("approve_payment");
    expect(keys({ isPm: true, toReceive: false, partsToAsk: 1 })).toEqual(["ask_payment"]);
    expect(keys({ status: "completed", poStatus: "received", toReceive: false, rateDue: true })).toEqual(["rate"]);
  });

  it("opens on the step it is at when nothing waits for me", () => {
    expect(startSection([], "approval")).toBe("approvals");
    expect(startSection([], "all")).toBe("payments");
  });
});

describe("the HOD changes items", () => {
  const item = { id: "i1", quantity: 6, description: "Digital multimeter", specs: "True RMS", itemType: "asset" };
  const d = (x: Partial<{ quantity: string; description: string; specs: string }>) => ({ quantity: "6", description: "Digital multimeter", specs: "True RMS", ...x });
  it("sends only what changed", () => {
    expect(itemChange(item, d({}))).toBeNull();
    expect(itemChange(item, d({ quantity: "6.00" }))).toBeNull();
    expect(itemChange(item, d({ quantity: "4" }))).toEqual({ id: "i1", quantity: "4" });
    expect(itemChange(item, d({ specs: "True RMS, CAT III" }))).toEqual({ id: "i1", specs: "True RMS, CAT III" });
    expect(itemChange({ ...item, specs: null }, d({ specs: "  " }))).toBeNull();
  });
  it("checks each item as the database does", () => {
    expect(itemProblemText(item, d({ quantity: "4.5" }))).toBe("Assets are whole units.");
    expect(itemProblemText({ itemType: "consumable" }, d({ quantity: "4.5" }))).toBeNull();
    expect(itemProblemText(item, d({ quantity: "0" }))).toBe("Enter how many (up to 2 decimals).");
    expect(itemProblemText(item, d({ description: " " }))).toBe("Say what is needed.");
  });
});

describe("where a stopped request stopped", () => {
  const step = (stage: "need" | "selection" | "spend", status: string, round = 1) => ({ stage, status, round });

  it("is nothing while the request is alive", () => {
    expect(stoppedAtOf({ status: "submitted", steps: [step("need", "pending")], liveQuotations: 0 })).toBeUndefined();
  });

  it("stops at Request when the HOD rejects", () => {
    expect(stoppedAtOf({ status: "rejected", steps: [step("need", "rejected")], liveQuotations: 0 })).toBe("request");
  });

  it("stops at Quotations when the selection is refused, or once quotations came in", () => {
    expect(stoppedAtOf({ status: "rejected", steps: [step("need", "approved"), step("selection", "rejected")], liveQuotations: 2 })).toBe("quotations");
    expect(stoppedAtOf({ status: "cancelled", steps: [step("need", "approved")], liveQuotations: 0 })).toBe("quotations");
    expect(stoppedAtOf({ status: "cancelled", steps: [step("need", "pending")], liveQuotations: 1 })).toBe("quotations");
  });

  it("stops at Approval when a spend approver refuses, or it is withdrawn during spend", () => {
    expect(stoppedAtOf({ status: "rejected", steps: [step("need", "approved"), step("spend", "rejected")], liveQuotations: 2 })).toBe("approval");
    expect(stoppedAtOf({ status: "cancelled", steps: [step("need", "approved"), step("spend", "pending")], liveQuotations: 2 })).toBe("approval");
  });

  it("reads only the latest round for a withdrawal", () => {
    // Sent back after spend, then withdrawn at the HOD in round 2.
    const steps = [step("need", "approved", 1), step("spend", "sent_back", 1), step("need", "pending", 2)];
    expect(stoppedAtOf({ status: "cancelled", steps, liveQuotations: 0 })).toBe("request");
  });
});
