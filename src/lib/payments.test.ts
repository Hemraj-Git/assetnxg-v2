import { describe, expect, it } from "vitest";
import {
  criteriaFor,
  documentsText,
  dueText,
  duesFor,
  earlierThan,
  inPaymentView,
  leftToRequest,
  lowCriteria,
  partAmounts,
  partState,
  planForKind,
  ratingAverage,
  readAmount,
  readPlanParts,
  scheduleProblem,
  scheduleTermsText,
  termsMissSchedule,
  totalPercent,
  vendorRatingText,
  vendorScore,
  type PartDraft,
  type Ratings,
  type SchedulePart,
  poPaymentTermsText,
} from "./payments";

const part = (over: Partial<PartDraft> = {}): PartDraft => ({ label: "Part", percent: "100", due: "after_receipt", days: "0", date: "", ...over });
const three = [part({ percent: "33.33", due: "advance" }), part({ percent: "33.33", due: "on_delivery" }), part({ percent: "33.34" })];

describe("the payment schedule", () => {
  it("adds up exactly: 33.33 + 33.33 + 33.34 is 100", () => {
    expect(totalPercent(three)).toBe(100);
    expect(scheduleProblem(three)).toBeNull();
    expect(totalPercent([part({ percent: "x" })])).toBeNull();
  });
  it("refuses 99% and 101%, no parts, 11 parts, 0% and a missing name", () => {
    expect(scheduleProblem([part({ percent: "50" }), part({ percent: "49" })])).toContain("99%");
    expect(scheduleProblem([part({ percent: "50" }), part({ percent: "51" })])).toContain("101%");
    expect(scheduleProblem([])).toContain("1 to 10");
    expect(scheduleProblem(Array.from({ length: 11 }, () => part({ percent: "9" })))).toContain("1 to 10");
    expect(scheduleProblem([part({ percent: "0" })])).toContain("above 0");
    expect(scheduleProblem([part({ percent: "33.333" })])).toContain("above 0");
    expect(scheduleProblem([part({ label: " " })])).toContain("name");
  });
  it("a date only on a PO; no dispatch or delivery on a service; up to 365 days", () => {
    expect(scheduleProblem([part({ due: "on_date", date: "31-12-2026" })])).toBeNull();
    expect(scheduleProblem([part({ due: "on_date" })])).toContain("DD-MM-YYYY");
    expect(scheduleProblem([part({ due: "on_date", date: "31-12-2026" })], { plan: true })).toContain("plan");
    expect(scheduleProblem([part({ due: "on_delivery" })], { service: true })).toContain("service");
    expect(scheduleProblem([part({ days: "366" })])).toContain("365");
  });
  it("rounds as the database does: the last part takes the difference", () => {
    expect(partAmounts(three, 1000.01)).toEqual([333.3, 333.3, 333.41]);
    expect(partAmounts([part({ percent: "30" }), part({ percent: "40" }), part({ percent: "30" })], 1000.01)).toEqual([300, 400, 300.01]);
    for (const total of [0.01, 1, 99.99, 123456.78, 10000000.01]) {
      const sum = partAmounts(three, total).reduce((a, b) => a + Math.round(b * 100), 0);
      expect(sum).toBe(Math.round(total * 100));
    }
  });
  it("reads a stored plan, and fits it to a service", () => {
    const plan = readPlanParts([{ label: "A", percent: 60, due: "on_delivery", days: 5 }, { label: "B", percent: 40, due: "advance" }, { bad: 1 }, null]);
    expect(plan).toEqual([part({ label: "A", percent: "60", due: "on_delivery", days: "5" }), part({ label: "B", percent: "40", due: "advance" })]);
    expect(planForKind(plan, true).map((p) => p.due)).toEqual(["after_receipt", "advance"]);
    expect(planForKind(plan, false).map((p) => p.due)).toEqual(["on_delivery", "advance"]);
    expect(readPlanParts("x")).toEqual([]);
  });
  it("says when a part is due", () => {
    expect(dueText({ due: "after_receipt", daysAfter: 15, dueDate: null })).toBe("After everything is received, within 15 days");
    expect(dueText({ due: "after_receipt", daysAfter: 0, dueDate: null }, true)).toBe("After the work is accepted");
    expect(dueText({ due: "on_date", daysAfter: 0, dueDate: "2026-12-31" })).toBe("On 31-12-2026");
    expect(duesFor(true).map((d) => d.value)).toEqual(["advance", "after_receipt", "on_date"]);
  });
});

describe("a part on its way to being paid", () => {
  const p = (over: Partial<SchedulePart>): SchedulePart => ({
    id: "1", position: 1, label: "Advance", percent: 30, amount: 300, due: "advance", daysAfter: 0, dueDate: null, eventOn: null, payBy: null, requested: 0, paid: 0, ...over,
  });
  const today = "2026-12-05";
  it("not due, due, overdue, asked for, part paid, paid", () => {
    expect(partState(p({}), today).text).toBe("Not due yet");
    expect(partState(p({ eventOn: "2026-12-06", payBy: "2026-12-06" }), today).text).toBe("Not due yet");
    expect(partState(p({ eventOn: "2026-12-05", payBy: "2026-12-05" }), today).text).toBe("Due now");
    expect(partState(p({ eventOn: "2026-12-01", payBy: "2026-12-31" }), today)).toEqual({ text: "Due, pay by 31-12-2026", tone: "warning" });
    expect(partState(p({ eventOn: "2026-11-01", payBy: "2026-12-04" }), today).tone).toBe("danger");
    expect(partState(p({ eventOn: "2026-12-01", requested: 300 }), today).text).toBe("Asked for");
    expect(partState(p({ eventOn: "2026-12-01", requested: 300, paid: 100 }), today).text).toBe("Part paid");
    expect(partState(p({ requested: 300, paid: 300 }), today).text).toBe("Paid");
    expect(partState(p({ amount: 0 }), today).text).toBe("Paid");
  });
  it("what is left to ask for, counted in paise", () => {
    expect(leftToRequest({ amount: 0.3, requested: 0.1 })).toBe(0.2);
    expect(leftToRequest({ amount: 300, requested: 300 })).toBe(0);
  });
  it("reads a typed amount", () => {
    expect(readAmount("1,000.50", 2000)).toEqual({ value: 1000.5 });
    expect(readAmount("300.01", 300)).toEqual({ error: "Only 300.00 is left." });
    for (const bad of ["", "0", "x", "1.005", "-5"]) expect(readAmount(bad, 2000)).toHaveProperty("error");
  });
  it("puts each request on one list; a sent-back one is the Manager's", () => {
    expect(inPaymentView("sent_back", "to_request")).toBe(true);
    expect(inPaymentView("pending_approval", "waiting")).toBe(true);
    expect(inPaymentView("part_paid", "to_pay")).toBe(true);
    expect(inPaymentView("paid", "to_pay")).toBe(false);
    expect(inPaymentView("cancelled", "all")).toBe(true);
  });
});

describe("documents and evaluation", () => {
  const r = (n: number, over: Partial<Ratings> = {}): Ratings => ({ quality: n, price: n, delivery: n, support: n, compliance: n, past_performance: n, ...over });
  it("counts the documents", () => {
    expect(documentsText([{ status: "received" }, { status: "pending" }, { status: "waived" }])).toBe("1 of 3 received, 1 not needed");
    expect(documentsText([{ status: "received" }])).toBe("1 of 1 received");
  });
  it("averages the six to 2 decimals, and flags a 1", () => {
    const x: Ratings = { quality: 5, price: 4, delivery: 4, support: 3, compliance: 5, past_performance: 4 };
    expect(ratingAverage(x)).toBe(4.17);
    expect(lowCriteria(x)).toEqual([]);
    expect(lowCriteria(r(3, { support: 1 }))).toEqual(["support"]);
  });
  it("a vendor's score over its evaluations", () => {
    expect(vendorScore([])).toBeNull();
    expect(vendorScore([r(5), r(2, { quality: 1 })])).toEqual({ average: 3.42, count: 2, by: r(3.5, { quality: 3 }) });
  });
  it("leaves Past Performance out of a vendor's first evaluation", () => {
    const first = r(4, { quality: 5, past_performance: null });
    expect(criteriaFor(false)).not.toContain("past_performance");
    expect(criteriaFor(false)).toHaveLength(5);
    expect(criteriaFor(true)).toHaveLength(6);
    expect(ratingAverage(first)).toBe(4.2);
    expect(lowCriteria(first)).toEqual([]);
    expect(vendorScore([first])!.by.past_performance).toBeNull();
    // Each order counts the same: (4.2 + 2) / 2, and Past Performance over the one that has it.
    expect(vendorScore([first, r(2)])).toMatchObject({ average: 3.1, count: 2, by: { past_performance: 2 } });
  });
  it("never gives a vendor nobody rated a figure", () => {
    expect(vendorRatingText({ average: 3.8, rated: 4, orders: 5 })).toBe("3.80 of 5 (4 orders)");
    expect(vendorRatingText({ average: 5, rated: 1, orders: 1 })).toBe("5.00 of 5 (1 order)");
    expect(vendorRatingText({ average: null, rated: 0, orders: 1 })).toBe("Not rated yet (1 order)");
    expect(vendorRatingText({ average: null, rated: 0, orders: 0 })).toBe("New vendor, no orders yet");
  });
  it("knows which evaluations came before one", () => {
    const list = [{ poId: "c" }, { poId: "b" }, { poId: "a" }];
    expect(earlierThan(list, "b")).toEqual([{ poId: "a" }]);
    expect(earlierThan(list, "a")).toEqual([]);
    expect(earlierThan(list, "not made yet")).toEqual(list);
  });
});

describe("payment terms and the schedule (audit L16)", () => {
  const t = (percent: number, due: SchedulePart["due"], daysAfter = 0, dueDate: string | null = null) => ({ percent, due, daysAfter, dueDate });
  const plan = [t(30, "advance"), t(40, "on_delivery", 15), t(30, "after_receipt", 30)];

  it("writes the terms from the schedule", () => {
    expect(scheduleTermsText(plan)).toBe("30% in advance, before delivery; 40% on delivery, within 15 days; 30% after everything is received, within 30 days.");
    expect(scheduleTermsText([t(100, "after_receipt", 30)], true)).toBe("100% after the work is accepted, within 30 days.");
    expect(scheduleTermsText([t(33.33, "on_date", 0, "2027-01-31")])).toBe("33.33% on 31-01-2027.");
    expect(scheduleTermsText([])).toBe("");
  });

  it("spots terms that leave out a share of the schedule", () => {
    expect(termsMissSchedule("100% within 30 days of delivery and a correct invoice", plan)).toBe(true);
    expect(termsMissSchedule(scheduleTermsText(plan), plan)).toBe(false);
    expect(termsMissSchedule("30 % advance, 40 % on delivery, balance 30 % in 30 days", plan)).toBe(false);
    expect(termsMissSchedule("100% within 30 days", [t(100, "after_receipt", 30)])).toBe(false);
    // "30 days" or "130%" is not a 30% share.
    expect(termsMissSchedule("Pay 40% and the rest within 30 days, 130% cap", plan)).toBe(true);
    expect(termsMissSchedule("33.33% now", [t(3.33, "advance")])).toBe(true);
    // Nothing written, or no schedule yet: nothing to compare.
    expect(termsMissSchedule("", plan)).toBe(false);
    expect(termsMissSchedule("100% within 30 days", [])).toBe(false);
  });
});

describe("poPaymentTermsText (the schedule decides, 10-12-2026)", () => {
  const schedule = [
    { percent: 50, due: "advance" as const, daysAfter: 0, dueDate: null },
    { percent: 50, due: "after_receipt" as const, daysAfter: 30, dueDate: null },
  ];
  it("writes a draft's terms from its schedule, then the other notes", () => {
    const t = poPaymentTermsText({ status: "draft", paymentTerms: "100% within 30 days of delivery.", paymentNotes: "Invoice in duplicate.", schedule });
    expect(t).toBe(`${scheduleTermsText(schedule)}
Invoice in duplicate.`);
    expect(t).not.toContain("100%");
  });
  it("a PO sent before keeps the text it was sent with", () => {
    expect(poPaymentTermsText({ status: "issued", paymentTerms: "100% within 30 days.", paymentNotes: null, schedule })).toBe("100% within 30 days.");
  });
  it("a new PO (no stored text) is written from its schedule at every status", () => {
    expect(poPaymentTermsText({ status: "approved", paymentTerms: null, paymentNotes: null, schedule })).toBe(scheduleTermsText(schedule));
    expect(poPaymentTermsText({ status: "draft", paymentTerms: null, paymentNotes: null, schedule: [] })).toBeNull();
  });
});
