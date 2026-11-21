import { describe, expect, it } from "vitest";
import {
  canGiveNow,
  monthLabel,
  shortOf,
  invoiceLineTotal,
  approverText,
  bandPreview,
  bandText,
  canUseDesk,
  chainFor,
  cheapestMatching,
  deskAccess,
  hoursSince,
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

// The SoMS template, with a DoFA limit of ₹1,00,000 for the Director.
const SOMS = [
  step({ stage: "need", position: 1, label: "HOD", approverKind: "department_head", roles: [] }),
  step({ stage: "need", position: 2, label: "PM", roles: ["procurement_manager"] }),
  step({ stage: "spend", position: 1, label: "Accounts" }),
  step({ stage: "spend", position: 2, label: "Director", roles: ["director"], amountFrom: 100000 }),
  step({ route: "urgent", stage: "need", position: 1, label: "Dean or Director", roles: ["dean", "director"] }),
];

describe("desk access", () => {
  it("gives Admins the desk, and procurement roles the procurement pages when the module is on", () => {
    expect(deskAccess(["admin"], [])).toEqual({ admin: true, procurement: false });
    expect(deskAccess(["accounts"], ["procurement"])).toEqual({ admin: false, procurement: true });
    expect(deskAccess(["accounts"], [])).toEqual({ admin: false, procurement: false });
    expect(canUseDesk(deskAccess(["faculty"], ["procurement"]))).toBe(false);
    expect(canUseDesk(deskAccess(["faculty", "dean"], ["procurement"]))).toBe(true);
  });
});

describe("who approves what", () => {
  it("says who a step is for", () => {
    expect(approverText({ approverKind: "department_head", roles: [] })).toBe("Head of the requester's department");
    expect(approverText({ approverKind: "role", roles: ["dean", "director"] })).toBe("Dean or Director / Principal");
  });

  it("writes bands plainly", () => {
    expect(bandText(null, null)).toBe("Any amount");
    expect(bandText(null, 100000)).toBe("Under ₹1,00,000");
    expect(bandText(100000, null)).toBe("₹1,00,000 and above");
    expect(bandText(100000, 500000)).toBe("₹1,00,000 to under ₹5,00,000");
  });

  it("picks the steps for an amount: need, then spend; a band applies from its lower limit", () => {
    expect(chainFor(SOMS, "standard", 99999.99).map((s) => s.label)).toEqual(["HOD", "PM", "Accounts"]);
    expect(chainFor(SOMS, "standard", 100000).map((s) => s.label)).toEqual(["HOD", "PM", "Accounts", "Director"]);
    expect(chainFor(SOMS, "urgent", 5).map((s) => s.label)).toEqual(["Dean or Director"]);
  });

  it("previews each band where the chain changes", () => {
    expect(bandPreview(SOMS, "standard")).toEqual([
      { band: "Under ₹1,00,000", chain: ["HOD", "PM", "Accounts"] },
      { band: "₹1,00,000 and above", chain: ["HOD", "PM", "Accounts", "Director"] },
    ]);
    expect(bandPreview(SOMS, "urgent")).toEqual([{ band: "Any amount", chain: ["Dean or Director"] }]);
  });

  it("handles exclusive bands and steps switched off", () => {
    const exclusive = [
      step({ stage: "spend", position: 1, label: "Accounts" }),
      step({ stage: "spend", position: 2, label: "Dean", amountFrom: 100000, amountTo: 500000 }),
      step({ stage: "spend", position: 3, label: "Director", amountFrom: 500000 }),
      step({ stage: "spend", position: 4, label: "Off", active: false }),
    ];
    expect(bandPreview(exclusive, "standard")).toEqual([
      { band: "Under ₹1,00,000", chain: ["Accounts"] },
      { band: "₹1,00,000 to under ₹5,00,000", chain: ["Accounts", "Dean"] },
      { band: "₹5,00,000 and above", chain: ["Accounts", "Director"] },
    ]);
  });
});

describe("requisition items", () => {
  const item = (quantity: string, estUnitCost: string, description = "Multimeter") => ({ description, specs: "", quantity, unit: "nos", estUnitCost });

  it("reads amounts with Indian grouping", () => {
    expect(parseAmount("1,00,000")).toBe(100000);
    expect(parseAmount(" ₹2,500.50 ")).toBe(2500.5);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("12.345")).toBe("bad");
    expect(parseAmount("abc")).toBe("bad");
  });

  it("checks each line", () => {
    expect(itemProblem(item("2", "4500"))).toBeNull();
    expect(itemProblem(item("2", ""))).toBeNull();
    expect(itemProblem(item("0", "1"))).toBe("Enter how many.");
    expect(itemProblem(item("two", "1"))).toBe("Enter how many.");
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

describe("invoiceLineTotal", () => {
  it("adds tax to the line, each rounded to paise as the database does", () => {
    expect(invoiceLineTotal(3, 333.33, 18)).toBe(1179.99);
    expect(invoiceLineTotal(10, 512, 0)).toBe(5120);
  });

  it("rounds halves up, where floats would round down", () => {
    expect(invoiceLineTotal(1.5, 99.99, 0)).toBe(149.99);
    expect(invoiceLineTotal(1, 0.05, 50)).toBe(0.08);
  });

  it("is 0 for a line not billed", () => {
    expect(invoiceLineTotal(0, 250, 18)).toBe(0);
  });
});

describe("the store", () => {
  it("gives what is left, up to what is in stock", () => {
    expect(canGiveNow(5, 0, 3)).toBe(3);
    expect(canGiveNow(5, 3, 10)).toBe(2);
    expect(canGiveNow(4, 4, 10)).toBe(0);
    expect(canGiveNow(2, 0, 0)).toBe(0);
  });

  it("is short of what is left beyond the stock, as the database works it", () => {
    expect(shortOf(5, 3, 0)).toBe(2);
    expect(shortOf(4, 4, 0)).toBe(0);
    expect(shortOf(2, 0, 1)).toBe(1);
    expect(shortOf(2, 0, -3)).toBe(2);
  });

  it("names a count's month", () => {
    expect(monthLabel("2026-11-01")).toBe("November 2026");
    expect(monthLabel("bad")).toBe("bad");
  });
});
