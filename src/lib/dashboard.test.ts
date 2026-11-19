import { describe, expect, it } from "vitest";
import { assetMix, headline, jobsRaised, needsAttention, parsePeriod, passRate, percentText, pmOnTime, weekStart, type JobFact } from "./dashboard";

const tz = "Asia/Kolkata";
const today = "2026-11-19"; // Thursday
const now = new Date("2026-11-19T06:30:00Z"); // 12:00 IST

const job = (over: Partial<JobFact>): JobFact => ({
  kind: "preventive",
  status: "scheduled",
  dueOn: today,
  createdAt: "2026-11-19T04:00:00Z",
  completedAt: null,
  assigned: true,
  ...over,
});

describe("headline", () => {
  it("counts open requests, PM due by today, pending inspections, rooms booked, items out", () => {
    const h = headline(
      {
        jobs: [job({}), job({ dueOn: "2026-11-25" }), job({ dueOn: "2026-11-10" }), job({ kind: "corrective" }), job({ status: "completed" })],
        requests: [
          { status: "open", dueAt: "2026-11-20T00:00:00Z", hasJob: false, createdAt: "2026-11-19T00:00:00Z" },
          { status: "resolved", dueAt: "2026-11-20T00:00:00Z", hasJob: true, createdAt: "2026-11-19T00:00:00Z" },
        ],
        inspections: [{ status: "in_progress", result: null, dueOn: today, completedAt: null }],
        repairs: [{ status: "out", expectedBackOn: today }, { status: "returned", expectedBackOn: today }],
        roomsBookedToday: 3,
      },
      today,
    );
    expect(h).toEqual({ openRequests: 1, pmDue: 2, inspectionsPending: 1, roomsBookedToday: 3, outForRepair: 1 });
  });
});

describe("needsAttention", () => {
  it("lists only what is non-zero", () => {
    const items = needsAttention(
      {
        jobs: [job({ dueOn: "2026-11-18" }), job({ assigned: false })],
        requests: [{ status: "in_progress", dueAt: "2026-11-19T06:00:00Z", hasJob: true, createdAt: "2026-11-18T00:00:00Z" }],
        inspections: [],
        repairs: [{ status: "out", expectedBackOn: "2026-11-19" }],
        contractsEnding: 2,
      },
      today,
      now,
    );
    expect(items.map((i) => [i.key, i.count])).toEqual([
      ["sla", 1],
      ["overdue-jobs", 1],
      ["unassigned", 1],
      ["contracts", 2],
    ]);
  });
});

describe("jobsRaised", () => {
  it("buckets by IST week, by kind", () => {
    expect(weekStart("2026-11-19")).toBe("2026-11-16");
    expect(weekStart("2026-11-16")).toBe("2026-11-16");
    expect(weekStart("2026-11-22")).toBe("2026-11-16");
    const rows = jobsRaised(
      [
        job({ createdAt: "2026-11-15T19:00:00Z" }), // 16-11 00:30 IST: this week
        job({ kind: "corrective", createdAt: "2026-11-15T17:00:00Z" }), // 15-11 IST: last week
        job({ createdAt: "2026-09-01T00:00:00Z" }), // outside 30 days
      ],
      30,
      today,
      tz,
    );
    expect(rows.at(-1)).toEqual({ period: "16-11", preventive: 1, corrective: 0, housekeeping: 0 });
    expect(rows.at(-2)).toEqual({ period: "09-11", preventive: 0, corrective: 1, housekeeping: 0 });
    expect(rows.reduce((n, r) => n + r.preventive + r.corrective + r.housekeeping, 0)).toBe(2);
  });
  it("12 months by month", () => {
    const rows = jobsRaised([job({ createdAt: "2026-02-10T00:00:00Z" })], 365, today, tz);
    expect(rows).toHaveLength(12);
    expect(rows[0].period).toBe("Dec");
    expect(rows.find((r) => r.period === "Feb")?.preventive).toBe(1);
  });
});

describe("rates", () => {
  it("pass rate and PM on time count only the period; nothing done shows —", () => {
    expect(
      passRate(
        [
          { status: "completed", result: "pass", dueOn: today, completedAt: "2026-11-18T05:00:00Z" },
          { status: "completed", result: "fail", dueOn: today, completedAt: "2026-11-18T05:00:00Z" },
          { status: "completed", result: "pass", dueOn: today, completedAt: "2026-01-01T05:00:00Z" },
        ],
        30,
        today,
        tz,
      ),
    ).toEqual({ passed: 1, completed: 2 });
    expect(
      pmOnTime(
        [
          job({ status: "completed", dueOn: "2026-11-18", completedAt: "2026-11-17T20:00:00Z" }), // 18-11 IST: on time
          job({ status: "completed", dueOn: "2026-11-18", completedAt: "2026-11-18T19:00:00Z" }), // 19-11 IST: late
          job({ kind: "corrective", status: "completed", completedAt: "2026-11-18T05:00:00Z" }),
        ],
        30,
        today,
        tz,
      ),
    ).toEqual({ onTime: 1, completed: 2 });
    expect(percentText(0, 0)).toBe("—");
    expect(percentText(2, 3)).toBe("67%");
  });
  it("asset mix and period parsing", () => {
    expect(assetMix([{ status: "operational" }, { status: "operational" }, { status: "retired" }])).toEqual({
      operational: 2,
      under_maintenance: 0,
      in_storage: 0,
      retired: 1,
    });
    expect(parsePeriod("90")).toBe(90);
    expect(parsePeriod("7")).toBe(30);
  });
});
