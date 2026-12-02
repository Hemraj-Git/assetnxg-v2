import { describe, expect, it } from "vitest";
import { askedForMore, isQuotationStep, nextStep, type StepInput } from "./next-step";

const req = (over: Partial<StepInput>): StepInput => ({
  status: "need_approved",
  urgent: false,
  requesterId: "someone",
  myApprovalId: null,
  myStage: null,
  liveQuotes: 0,
  askedMore: false,
  hasPo: false,
  ...over,
});
const executive = { me: "me", roles: ["procurement_executive"] as const, minQuotes: 2 };
const manager = { me: "me", roles: ["procurement_manager"] as const, minQuotes: 2 };
const label = (r: Partial<StepInput>, who: Parameters<typeof nextStep>[1]) => nextStep(req(r), who)?.label ?? null;

describe("what the Executive does next", () => {
  it("collects quotations, gets more when the HOD asks, then sends them", () => {
    expect(label({}, executive)).toBe("Collect quotations (0 of 2)");
    expect(label({ liveQuotes: 1 }, executive)).toBe("Collect quotations (1 of 2)");
    expect(label({ liveQuotes: 2 }, executive)).toBe("Send to the HOD");
    expect(label({ liveQuotes: 2, askedMore: true }, executive)).toBe("Get more quotations (2 so far)");
  });
  it("has nothing on urgent requests, with the HOD, or once approved", () => {
    expect(label({ urgent: true }, executive)).toBeNull();
    for (const status of ["draft", "submitted", "selection_pending", "spend_pending", "approved", "ordered", "completed"] as const) {
      expect(label({ status }, executive)).toBeNull();
    }
  });
});

describe("what the Manager does next", () => {
  it("selects the urgent vendor and generates the PO, but quotations aren't listed", () => {
    expect(label({ urgent: true }, manager)).toBe("Select the vendor");
    expect(label({ status: "approved" }, manager)).toBe("Generate the purchase order");
    expect(label({ status: "approved", hasPo: true }, manager)).toBeNull();
    expect(label({}, manager)).toBeNull();
  });
  it("not the vendor of their own urgent request; the PO of any", () => {
    expect(label({ urgent: true, requesterId: "me" }, manager)).toBeNull();
    expect(label({ status: "approved", requesterId: "me" }, manager)).toBe("Generate the purchase order");
  });
});

describe("approvals", () => {
  const anyone = { me: "me", roles: ["faculty"] as const, minQuotes: 2 };
  it("say what is decided, for whoever the database asks", () => {
    expect(label({ status: "submitted", myApprovalId: "a", myStage: "need" }, anyone)).toBe("Approve the need");
    expect(label({ status: "selection_pending", myApprovalId: "a", myStage: "selection" }, anyone)).toBe("Select a quotation");
    expect(label({ status: "spend_pending", myApprovalId: "a", myStage: "spend" }, anyone)).toBe("Approve the purchase");
    expect(label({ status: "submitted" }, anyone)).toBeNull();
    expect(label({}, anyone)).toBeNull();
  });
  it("the drawer starts with the quotations only when the step is there", () => {
    const at = (r: Partial<StepInput>, who: Parameters<typeof nextStep>[1]) => isQuotationStep(nextStep(req(r), who));
    expect([at({}, executive), at({ liveQuotes: 2 }, executive), at({ urgent: true }, manager)]).toEqual([true, true, true]);
    expect([at({ status: "approved" }, manager), at({ myApprovalId: "a", myStage: "need" }, anyone), isQuotationStep(null)]).toEqual([false, false, false]);
  });
});

describe("the HOD asked for more quotations", () => {
  const sentBack = { stage: "selection", status: "sent_back", round: 1, decided_at: "2026-12-01T10:00:00Z" };
  const quote = (updated_at: string, status = "received") => ({ status, updated_at });
  it("until one is added or changed after that", () => {
    expect(askedForMore(1, [sentBack], [quote("2026-12-01T09:00:00Z")])).toBe(true);
    expect(askedForMore(1, [sentBack], [quote("2026-12-01T09:00:00Z"), quote("2026-12-01T11:00:00+00:00")])).toBe(false);
    expect(askedForMore(1, [sentBack], [quote("2026-12-01T11:00:00Z", "withdrawn")])).toBe(true);
  });
  it("only this round, and only their latest word", () => {
    expect(askedForMore(2, [sentBack], [])).toBe(false);
    expect(askedForMore(1, [sentBack, { ...sentBack, status: "approved", decided_at: "2026-12-02T10:00:00Z" }], [])).toBe(false);
    expect(askedForMore(1, [{ ...sentBack, stage: "need" }], [])).toBe(false);
    expect(askedForMore(1, [], [])).toBe(false);
  });
});
