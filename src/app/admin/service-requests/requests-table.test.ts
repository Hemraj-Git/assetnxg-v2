import { describe, expect, it } from "vitest";
import type { RequestRow } from "./data";
import { parseRequestView, requestSearchText, requestSortValue, requestViewCounts } from "./requests-table";

const now = new Date("2026-11-18T10:00:00Z");
const row = (over: Partial<RequestRow>): RequestRow => ({
  id: "1",
  code: "SR-2026-0001",
  kind: "maintenance",
  title: "AC not cooling",
  description: "Warm air",
  photos: [],
  roomId: "r",
  place: "Lab 204 · Block A",
  assetId: null,
  assetCode: null,
  assetName: null,
  priority: "high",
  priorityLocked: true,
  slaHours: 12,
  dueAt: "2026-11-18T20:00:00Z",
  status: "open",
  requesterName: "Dr Meera Iyer",
  requesterEmail: "meera@example.edu",
  requesterPhone: null,
  requesterRole: "faculty",
  job: null,
  resolvedAt: null,
  closedAt: null,
  closedBy: null,
  closeReason: null,
  createdAt: "2026-11-18T08:00:00Z",
  ...over,
});

describe("service request views", () => {
  it("defaults to open", () => {
    expect(parseRequestView({})).toBe("active");
    expect(parseRequestView({ view: "overdue" })).toBe("overdue");
    expect(parseRequestView({ view: "escalated" })).toBe("active");
  });

  it("counts each view", () => {
    const rows = [
      row({ id: "a" }),
      row({ id: "b", status: "in_progress", job: { id: "j", code: "WO-CR-2026-0001", status: "scheduled", assignee: "Ravi" } }),
      row({ id: "c", dueAt: "2026-11-18T09:00:00Z" }),
      row({ id: "d", status: "resolved", dueAt: "2026-11-18T09:00:00Z" }),
      row({ id: "e", status: "closed" }),
    ];
    expect(requestViewCounts(rows, now)).toEqual({ active: 3, no_job: 2, overdue: 1, resolved: 1, closed: 1, all: 5 });
  });

  it("finds by requester and job number", () => {
    const text = requestSearchText(row({ job: { id: "j", code: "WO-CR-2026-0007", status: "scheduled", assignee: null } }));
    expect(text).toContain("Dr Meera Iyer");
    expect(text).toContain("WO-CR-2026-0007");
  });

  it("sorts deadlines only for active requests", () => {
    expect(requestSortValue(row({}), "due")).toBe("2026-11-18T20:00:00Z");
    expect(requestSortValue(row({ status: "closed" }), "due")).toBeNull();
  });
});
