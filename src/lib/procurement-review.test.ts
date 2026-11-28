import { describe, expect, it } from "vitest";
import { describeSpendChain, itemProblem, quoteExpired, sendBackText, urgentClock, type SpendStep } from "@/lib/procurement";

// The workflow review (owner, 27-11-2026): who approves a selection, the
// urgent clock, expired quotations, where a send-back goes.

const STANDARD: SpendStep[] = [
  { label: "Procurement Manager", amountFrom: null, amountTo: null },
  { label: "Dean", amountFrom: null, amountTo: null },
  { label: "Director", amountFrom: 100000, amountTo: null },
];

describe("describeSpendChain", () => {
  it("lists the steps that apply at the amount, from the organisation's settings", () => {
    expect(describeSpendChain(STANDARD, 100000)).toBe("It then goes for approval: Procurement Manager → Dean.");
    expect(describeSpendChain(STANDARD, 100001)).toBe("It then goes for approval: Procurement Manager → Dean → Director.");
  });
  it("says so when nothing more is needed", () => {
    expect(describeSpendChain([], 5000)).toBe("No further approval is needed: the purchase order comes next.");
    expect(describeSpendChain([{ label: "Director", amountFrom: 100000, amountTo: null }], 5000)).toBe(
      "No further approval is needed: the purchase order comes next.",
    );
  });
  it("respects an upper band", () => {
    const steps: SpendStep[] = [{ label: "Dean", amountFrom: null, amountTo: 50000 }];
    expect(describeSpendChain(steps, 50000)).toContain("Dean");
    expect(describeSpendChain(steps, 50001)).toContain("No further approval");
  });
});

describe("urgentClock", () => {
  const sent = "2026-11-27T04:00:00Z";
  it("counts up while open", () => {
    expect(urgentClock(sent, null, new Date("2026-11-27T09:00:00Z"))).toEqual({ text: "Sent 5 hours ago (aim: closed within 48)", late: false });
    expect(urgentClock(sent, null, new Date("2026-11-27T05:00:00Z")).text).toBe("Sent 1 hour ago (aim: closed within 48)");
  });
  it("flags it past 48 hours", () => {
    expect(urgentClock(sent, null, new Date("2026-11-29T06:00:00Z"))).toEqual({ text: "Past 48 hours: sent 50 hours ago", late: true });
  });
  it("stops when the request is closed", () => {
    expect(urgentClock(sent, "2026-11-28T11:00:00Z", new Date("2026-12-10T00:00:00Z"))).toEqual({ text: "Done in 31 hours", late: false });
  });
});

describe("quoteExpired", () => {
  it("is expired only after its last valid day", () => {
    expect(quoteExpired("2026-11-27", "2026-11-27")).toBe(false);
    expect(quoteExpired("2026-11-26", "2026-11-27")).toBe(true);
    expect(quoteExpired(null, "2026-11-27")).toBe(false);
  });
});

describe("sendBackText", () => {
  it("says where each send-back goes", () => {
    expect(sendBackText("need", false)).toContain("requester");
    expect(sendBackText("selection", false)).toContain("more quotations");
    expect(sendBackText("spend", false)).toContain("HOD");
    expect(sendBackText("spend", true)).toContain("Procurement Manager");
    expect(sendBackText("po", false)).toContain("draft");
  });
});

describe("itemProblem by type (owner, 28-11-2026)", () => {
  const base = { description: "Item", specs: "", unit: "nos", estUnitCost: "" };
  it("counts assets in whole units", () => {
    expect(itemProblem({ ...base, quantity: "2", itemType: "asset" })).toBeNull();
    expect(itemProblem({ ...base, quantity: "1.5", itemType: "asset" })).toMatch(/whole number/);
  });
  it("lets consumables and services take up to 2 decimals", () => {
    expect(itemProblem({ ...base, quantity: "150.5", itemType: "consumable" })).toBeNull();
    expect(itemProblem({ ...base, quantity: "400.25", itemType: "service" })).toBeNull();
    expect(itemProblem({ ...base, quantity: "1.255", itemType: "consumable" })).toMatch(/up to 2 decimals/);
    expect(itemProblem({ ...base, quantity: "0", itemType: "consumable" })).toMatch(/how many/);
  });
});
