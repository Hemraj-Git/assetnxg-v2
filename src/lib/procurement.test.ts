import { describe, expect, it } from "vitest";
import {
  approverText,
  bandPreview,
  bandText,
  canUseAssistant, canUseDesk,
  chainFor,
  cheapestMatching,
  deskAccess,
  hoursSince,
  isOpenPo,
  itemProblem,
  itemsTotal,
  parseAmount,
  quoteLineProblem,
  quoteTotals,
  type StepLike,
} from "./procurement";

const step = (s: Partial<StepLike> & Pick<StepLike, "stage" | "position" | "label">): StepLike => ({
  route: "standard",
  approverKind: "role",
  roles: ["accounts"],
  amountFrom: null,
  amountTo: null,
  active: true,
  ...s,
});

// The template (owner, 24-11-2026): the Director signs above ₹1,00,000;
// Accounts approves the purchase order on both routes.
const SOMS = [
  step({ stage: "need", position: 1, label: "HOD", approverKind: "department_head", roles: [] }),
  step({ stage: "spend", position: 1, label: "PM", roles: ["procurement_manager"] }),
  step({ stage: "spend", position: 2, label: "Dean", roles: ["dean"] }),
  step({ stage: "spend", position: 3, label: "Director", roles: ["director"], amountFrom: 100000 }),
  step({ route: "urgent", stage: "need", position: 1, label: "HOD", approverKind: "department_head", roles: [] }),
  step({ route: "urgent", stage: "spend", position: 1, label: "Dean", roles: ["dean"] }),
  step({ route: "urgent", stage: "spend", position: 2, label: "Director", roles: ["director"], amountFrom: 100000 }),
  step({ stage: "po", position: 1, label: "Accounts" }),
];

describe("desk access", () => {
  it("gives Admins the desk, and procurement roles the procurement pages when the module is on", () => {
    expect(deskAccess(["admin"], [])).toEqual({ admin: true, procurement: false, reports: true, inventory: true, staff: false });
    expect(deskAccess(["accounts"], ["procurement"])).toEqual({ admin: false, procurement: true, reports: true, inventory: true, staff: true });
    expect(deskAccess(["accounts"], [])).toEqual({ admin: false, procurement: false, reports: false, inventory: true, staff: false });
    expect(deskAccess(["procurement_executive"], ["procurement"])).toEqual({ admin: false, procurement: true, reports: false, inventory: true, staff: true });
    // Every staff member has the desk for procurement (owner, 02-12-2026), never a guest.
    for (const r of ["faculty", "technician", "housekeeping"] as const) {
      const a = deskAccess([r], ["procurement"]);
      // …but not the assets or the inventory (owner, 10-12-2026).
      expect(a).toEqual({ admin: false, procurement: false, reports: false, inventory: false, staff: true });
      expect([canUseDesk(a), canUseAssistant(a)]).toEqual([true, false]);
    }
    expect(canUseDesk(deskAccess(["guest"], ["procurement"]))).toBe(false);
    // The rest of the procurement flow keeps the inventory (owner, 10-12-2026).
    for (const r of ["procurement_manager", "hod", "dean", "director"] as const) expect(deskAccess([r], ["procurement"]).inventory).toBe(true);
    expect(canUseDesk(deskAccess(["faculty"], ["maintenance"]))).toBe(false);
    expect(canUseAssistant(deskAccess(["faculty", "dean"], ["procurement"]))).toBe(true);
  });
});

describe("an order going ahead", () => {
  it("a received one still is: it has to be issued and paid; closed and cancelled aren't", () => {
    expect((["draft", "pending_approval", "approved", "issued", "acknowledged", "part_received", "received"] as const).every(isOpenPo)).toBe(true);
    expect(isOpenPo("closed") || isOpenPo("cancelled")).toBe(false);
  });
});

describe("who approves what", () => {
  it("payment steps don't change who approves a request", () => {
    const steps = [step({ stage: "need", position: 1, label: "HOD" }), step({ stage: "payment", position: 1, label: "Dean", amountFrom: 5000 })];
    expect(bandPreview(steps, "standard")).toEqual([{ band: "Any amount", chain: ["HOD"] }]);
  });

  it("says who a step is for", () => {
    expect(approverText({ approverKind: "department_head", roles: [] })).toBe("Head of the requester's department");
    expect(approverText({ approverKind: "role", roles: ["dean", "director"] })).toBe("Dean or Director");
  });

  it("writes bands plainly: above X, up to and including Y", () => {
    expect(bandText(null, null)).toBe("Any amount");
    expect(bandText(null, 100000)).toBe("Up to ₹1,00,000");
    expect(bandText(100000, null)).toBe("Above ₹1,00,000");
    expect(bandText(100000, 500000)).toBe("Above ₹1,00,000, up to ₹5,00,000");
    // In the client's currency and number format.
    expect(bandText(100000, 500000, "₦", "en-GB")).toBe("Above ₦100,000, up to ₦500,000");
  });

  it("picks the steps for an amount: need, purchase, then the PO; ₹1,00,000 exactly stays with the Dean", () => {
    expect(chainFor(SOMS, "standard", 100000).map((s) => s.label)).toEqual(["HOD", "PM", "Dean", "Accounts"]);
    expect(chainFor(SOMS, "standard", 100000.01).map((s) => s.label)).toEqual(["HOD", "PM", "Dean", "Director", "Accounts"]);
    expect(chainFor(SOMS, "urgent", 5).map((s) => s.label)).toEqual(["HOD", "Dean", "Accounts"]);
    expect(chainFor(SOMS, "urgent", 250000).map((s) => s.label)).toEqual(["HOD", "Dean", "Director", "Accounts"]);
  });

  it("previews each band where the chain changes", () => {
    expect(bandPreview(SOMS, "standard")).toEqual([
      { band: "Up to ₹1,00,000", chain: ["HOD", "PM", "Dean", "Accounts"] },
      { band: "Above ₹1,00,000", chain: ["HOD", "PM", "Dean", "Director", "Accounts"] },
    ]);
    expect(bandPreview(SOMS, "urgent")).toEqual([
      { band: "Up to ₹1,00,000", chain: ["HOD", "Dean", "Accounts"] },
      { band: "Above ₹1,00,000", chain: ["HOD", "Dean", "Director", "Accounts"] },
    ]);
  });

  it("handles exclusive bands and steps switched off", () => {
    const exclusive = [
      step({ stage: "spend", position: 1, label: "Accounts" }),
      step({ stage: "spend", position: 2, label: "Dean", amountFrom: 100000, amountTo: 500000 }),
      step({ stage: "spend", position: 3, label: "Director", amountFrom: 500000 }),
      step({ stage: "spend", position: 4, label: "Off", active: false }),
    ];
    expect(bandPreview(exclusive, "standard")).toEqual([
      { band: "Up to ₹1,00,000", chain: ["Accounts"] },
      { band: "Above ₹1,00,000, up to ₹5,00,000", chain: ["Accounts", "Dean"] },
      { band: "Above ₹5,00,000", chain: ["Accounts", "Director"] },
    ]);
  });
});

describe("requisition items", () => {
  const item = (quantity: string, estUnitCost: string, description = "Multimeter") => ({ description, specs: "", quantity, unit: "nos", estUnitCost });

  it("reads amounts with Indian grouping", () => {
    expect(parseAmount("1,00,000")).toBe(100000);
    expect(parseAmount(" ₹2,500.50 ")).toBe(2500.5);
    expect(parseAmount("₦ 2,500")).toBe(2500);
    expect(parseAmount("AED 1,250.75")).toBe(1250.75);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("12.345")).toBe("bad");
    expect(parseAmount("abc")).toBe("bad");
  });

  it("checks each line", () => {
    expect(itemProblem(item("2", "4500"))).toBeNull();
    expect(itemProblem(item("2", ""))).toBeNull();
    expect(itemProblem(item("0", "1"))).toBe("Enter how many, as a number (up to 2 decimals).");
    expect(itemProblem(item("two", "1"))).toBe("Enter how many, as a number (up to 2 decimals).");
    // Consumables take decimals (owner, 28-11-2026); assets are whole units (procurement-review.test.ts).
    expect(itemProblem(item("1.5", "1"))).toBeNull();
    expect(itemProblem(item("1", "x"))).toBe("Enter the cost per unit as a number, or leave it blank.");
    expect(itemProblem(item("1", "1", "  "))).toBe("Say what is needed.");
  });

  it("adds up the estimate (blank costs count as 0)", () => {
    expect(itemsTotal([item("2", "4,500"), item("1.5", "100.10"), item("3", "")])).toBe(9150.15);
  });
});

describe("quotations", () => {
  it("checks a line", () => {
    expect(quoteLineProblem({ requisitionItemId: "x", unitPrice: "1,250.50", taxPercent: "18%" })).toBeNull();
    expect(quoteLineProblem({ requisitionItemId: "x", unitPrice: "", taxPercent: "" })).toBe("Enter the price per unit.");
    expect(quoteLineProblem({ requisitionItemId: "x", unitPrice: "abc", taxPercent: "" })).toBe("Enter the price as a number, for example 1,250.50.");
    expect(quoteLineProblem({ requisitionItemId: "x", unitPrice: "10", taxPercent: "120" })).toBe("Tax is a percentage from 0 to 100.");
  });

  it("adds up like the database (2 × 1,000 at 18% + 500 = 2,860)", () => {
    expect(quoteTotals([{ quantity: 2, unitPrice: 1000, taxPercent: 18 }, { quantity: 1, unitPrice: 500, taxPercent: 0 }])).toEqual({ subtotal: 2500, tax: 360, total: 2860 });
  });

  it("finds the cheapest quotation that matches the specification", () => {
    const q = (id: string, total: number, matchesSpec = true, status = "received") => ({ id, total, matchesSpec, status });
    expect(cheapestMatching([q("a", 3000), q("b", 2000, false), q("c", 2500), q("d", 1000, true, "withdrawn")])).toBe("c");
    expect(cheapestMatching([q("b", 2000, false)])).toBeNull();
  });

  it("counts hours for the urgent 48-hour aim", () => {
    expect(hoursSince("2026-11-19T00:00:00Z", new Date("2026-11-20T01:30:00Z"))).toBe(25);
  });
});
