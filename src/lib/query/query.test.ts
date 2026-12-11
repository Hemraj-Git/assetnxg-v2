import { describe, expect, it } from "vitest";
import { HttpError, shouldRetry } from "./fetch-json";
import { qk } from "./keys";
import { apiFailure } from "./route-errors";

describe("query keys", () => {
  it("always start with the client, so clients never share an entry", () => {
    const a = "11111111-1111-1111-1111-111111111111";
    const b = "22222222-2222-2222-2222-222222222222";
    for (const make of [qk.bell, qk.navBadges, qk.roomsInUse]) {
      expect(make(a).slice(0, 2)).toEqual(["org", a]);
      expect(make(a)).not.toEqual(make(b));
    }
    expect(qk.org(a)).toEqual(["org", a]);
  });
});

describe("shouldRetry", () => {
  it("never retries signed out, no access or not found", () => {
    for (const status of [401, 403, 404]) expect(shouldRetry(0, new HttpError(status, "x"))).toBe(false);
  });
  it("retries a server or network failure once", () => {
    expect(shouldRetry(0, new HttpError(500, "x"))).toBe(true);
    expect(shouldRetry(0, new TypeError("Failed to fetch"))).toBe(true);
    expect(shouldRetry(1, new HttpError(500, "x"))).toBe(false);
  });
});

describe("apiFailure", () => {
  it("maps each reason to its status and plain words", () => {
    expect(apiFailure("signed-out")).toEqual({ status: 401, message: "You're signed out. Sign in again." });
    expect(apiFailure("forbidden").status).toBe(403);
    expect(apiFailure("failed")).toEqual({ status: 500, message: "Couldn't load. Try again." });
  });
});
