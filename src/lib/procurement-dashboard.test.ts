import { describe, expect, it } from "vitest";
import { monthFigures, monthStart, pipeline, waitingTiles, type DashInput, type DashRequisition } from "./procurement-dashboard";

const req = (over: Partial<DashRequisition>): DashRequisition => ({
  id: Math.random().toString(36).slice(2),
  status: "submitted",
  urgent: false,
  estimatedTotal: 1000,
  requesterId: "someone",
  myApprovalId: null,
  myStage: null,
  liveQuotes: 0,
  askedMore: false,
  hasPo: false,
  submittedAt: "2026-11-02T05:00:00Z",
  closedAt: null,
  ...over,
});

const base: DashInput = { me: "me", roles: [], minQuotes: 2, requisitions: [], pos: [], receiptsToMark: 0, linesToStock: 0, toIssue: 0, services: { toAsk: 0, notSatisfactory: 0, toMark: 0, mineToCheck: 0 }, toRegister: { mine: 0, all: 0 }, payments: { toRequest: { count: 0, amount: 0 }, sentBack: 0, mine: { count: 0, amount: 0 }, toPay: { count: 0, amount: 0 } }, documentsToCheck: 0, toEvaluate: 0, now: "2026-11-05T05:00:00Z" };
const count = (tiles: ReturnType<typeof waitingTiles>, key: string) => tiles.find((t) => t.key === key)?.count;

describe("payments, documents and evaluation", () => {
  const payments = { toRequest: { count: 2, amount: 700 }, sentBack: 1, mine: { count: 3, amount: 900 }, toPay: { count: 4, amount: 1200 } };
  it("the Manager asks; the Dean and Director approve; Accounts pays", () => {
    const pm = waitingTiles({ ...base, roles: ["procurement_manager"], payments: { ...payments, mine: { count: 0, amount: 0 } } });
    expect([count(pm, "pay-ask"), count(pm, "pay-back"), count(pm, "pay-approve"), count(pm, "pay")]).toEqual([2, 1, undefined, undefined]);
    const dean = waitingTiles({ ...base, roles: ["dean"], payments });
    expect([count(dean, "pay-approve"), count(dean, "pay-ask"), count(dean, "pay")]).toEqual([3, undefined, undefined]);
    const accounts = waitingTiles({ ...base, roles: ["accounts"], payments: { ...payments, mine: { count: 0, amount: 0 } } });
    expect([count(accounts, "pay"), count(accounts, "pay-approve")]).toEqual([4, undefined]);
    expect(accounts.find((t) => t.key === "pay")?.amount).toBe(1200);
  });
  it("the Executive and the Manager check documents and evaluate vendors", () => {
    const ex = waitingTiles({ ...base, roles: ["procurement_executive"], documentsToCheck: 5, toEvaluate: 2, payments });
    expect([count(ex, "documents"), count(ex, "evaluate"), count(ex, "pay-ask")]).toEqual([5, 2, undefined]);
    expect(count(waitingTiles({ ...base, roles: ["accounts"], documentsToCheck: 5, toEvaluate: 2 }), "documents")).toBeUndefined();
  });
});

describe("services, registering and the 48 hours", () => {
  it("the Executive's service tiles show only when there is something", () => {
    expect(count(waitingTiles({ ...base, roles: ["procurement_executive"] }), "service-ask")).toBeUndefined();
    const tiles = waitingTiles({ ...base, roles: ["procurement_executive"], services: { toAsk: 1, notSatisfactory: 2, toMark: 3, mineToCheck: 0 } });
    expect([count(tiles, "service-ask"), count(tiles, "service-fix"), count(tiles, "service-mark")]).toEqual([1, 2, 3]);
  });
  it("mine to check and to register; the Admin sees everyone's", () => {
    const tiles = waitingTiles({ ...base, roles: ["admin"], services: { toAsk: 5, notSatisfactory: 0, toMark: 0, mineToCheck: 1 }, toRegister: { mine: 2, all: 7 } });
    expect([count(tiles, "check-work"), count(tiles, "register"), count(tiles, "register-all")]).toEqual([1, 2, 7]);
    expect(count(tiles, "service-ask")).toBeUndefined();
  });
  it("urgent requests over 48 hours, while still open", () => {
    const tiles = waitingTiles({
      ...base,
      roles: ["dean"],
      now: "2026-11-05T05:00:00Z",
      requisitions: [
        req({ urgent: true, status: "spend_pending", submittedAt: "2026-11-02T05:00:00Z" }),
        req({ urgent: true, status: "spend_pending", submittedAt: "2026-11-04T05:00:00Z" }),
        req({ urgent: true, status: "completed", submittedAt: "2026-11-01T05:00:00Z" }),
        req({ status: "spend_pending", submittedAt: "2026-11-01T05:00:00Z" }),
      ],
    });
    expect(count(tiles, "late")).toBe(1);
  });
});

describe("waiting for you", () => {
  it("the Executive: quotations to collect, ready for the HOD, POs, deliveries, inventory, issuing", () => {
    const tiles = waitingTiles({
      ...base,
      roles: ["procurement_executive"],
      requisitions: [req({ status: "need_approved", liveQuotes: 1 }), req({ status: "need_approved", liveQuotes: 2 }), req({ status: "need_approved", urgent: true })],
      pos: [
        { id: "a", status: "approved", total: 10, issuedAt: null, myApprovalId: null, round: 1 },
        { id: "b", status: "issued", total: 10, issuedAt: "2026-11-03T05:00:00Z", myApprovalId: null, round: 1 },
        { id: "c", status: "part_received", total: 10, issuedAt: "2026-11-03T05:00:00Z", myApprovalId: null, round: 1 },
      ],
      receiptsToMark: 1,
      linesToStock: 3,
      toIssue: 2,
    });
    expect(count(tiles, "quotes")).toBe(1);
    expect(count(tiles, "to-hod")).toBe(1);
    expect(count(tiles, "to-vendor")).toBe(1);
    expect(count(tiles, "due")).toBe(2);
    expect(count(tiles, "mark")).toBe(1);
    expect(count(tiles, "stock")).toBe(3);
    expect(count(tiles, "issue")).toBe(2);
    // Urgent requests skip quotations; that is the Manager's tile.
    expect(count(tiles, "urgent-vendor")).toBeUndefined();
    expect(count(tiles, "po-approve")).toBeUndefined();
  });

  it("the Manager: urgent vendors, POs to generate, POs sent back, and approvals", () => {
    const tiles = waitingTiles({
      ...base,
      roles: ["procurement_manager"],
      requisitions: [
        req({ status: "need_approved", urgent: true }),
        req({ status: "approved" }),
        req({ status: "approved", hasPo: true }),
        req({ status: "spend_pending", myApprovalId: "x", myStage: "spend", estimatedTotal: 5000 }),
      ],
      pos: [{ id: "a", status: "draft", total: 10, issuedAt: null, myApprovalId: null, round: 1 }, { id: "b", status: "draft", total: 10, issuedAt: null, myApprovalId: null, round: 0 }],
    });
    expect(count(tiles, "urgent-vendor")).toBe(1);
    expect(count(tiles, "po-generate")).toBe(1);
    expect(count(tiles, "po-back")).toBe(1);
    expect(tiles.find((t) => t.key === "approve")).toMatchObject({ count: 1, amount: 5000 });
  });

  it("Accounts: purchase orders to approve, with their total", () => {
    const tiles = waitingTiles({
      ...base,
      roles: ["accounts"],
      pos: [{ id: "a", status: "pending_approval", total: 1200, issuedAt: null, myApprovalId: "x", round: 1 }],
    });
    expect(tiles.map((t) => t.key)).toEqual(["pay", "po-approve"]);
    expect(tiles.find((t) => t.key === "po-approve")).toMatchObject({ count: 1, amount: 1200 });
  });

  it("an HOD sees the quotations to select apart from approvals; nothing else without a role", () => {
    const tiles = waitingTiles({ ...base, roles: ["faculty"], requisitions: [req({ status: "selection_pending", myApprovalId: "x", myStage: "selection" })] });
    expect(tiles.map((t) => t.key)).toEqual(["select"]);
  });

  it("the Dean always has the approvals tile, with the urgent ones called out", () => {
    const tiles = waitingTiles({ ...base, roles: ["dean"], requisitions: [req({ status: "spend_pending", urgent: true, myApprovalId: "x", myStage: "spend" })] });
    expect(tiles.find((t) => t.key === "approve")).toMatchObject({ count: 1, hint: "1 urgent" });
    expect(waitingTiles({ ...base, roles: ["dean"] }).find((t) => t.key === "approve")?.count).toBe(0);
  });
});

describe("pipeline and this month", () => {
  it("groups the open requisitions into four stages", () => {
    const rows = [req({ status: "submitted" }), req({ status: "need_approved" }), req({ status: "selection_pending" }), req({ status: "approved" }), req({ status: "ordered" }), req({ status: "completed" }), req({ status: "draft" })];
    expect(pipeline(rows).map((p) => p.value)).toEqual([1, 2, 1, 1]);
  });

  it("counts value sent to vendors and completions this month, and the average days", () => {
    const f = monthFigures(
      {
        ...base,
        requisitions: [
          req({ status: "completed", submittedAt: "2026-11-01T00:00:00Z", closedAt: "2026-11-11T00:00:00Z" }),
          req({ status: "completed", submittedAt: "2026-10-20T00:00:00Z", closedAt: "2026-10-25T00:00:00Z" }),
          req({ status: "spend_pending", urgent: true }),
        ],
        pos: [
          { id: "a", status: "issued", total: 1500, issuedAt: "2026-11-05T05:00:00Z", myApprovalId: null, round: 1 },
          { id: "b", status: "received", total: 900, issuedAt: "2026-10-30T05:00:00Z", myApprovalId: null, round: 1 },
          { id: "c", status: "cancelled", total: 700, issuedAt: "2026-11-06T05:00:00Z", myApprovalId: null, round: 1 },
        ],
      },
      monthStart("2026-11-27"),
      "2026-11-27",
    );
    expect(f).toEqual({ ordered: 1500, completed: 1, avgDays: 7.5, urgentOpen: 1 });
  });
});
