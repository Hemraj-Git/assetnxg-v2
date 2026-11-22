import { describe, expect, it } from "vitest";
import { requestHost } from "./request-host";

const headers = (init: Record<string, string>) => new Headers(init);

describe("requestHost", () => {
  it("prefers x-forwarded-host (the page rendered after a Server Action redirect)", () => {
    expect(requestHost(headers({ host: "localhost:3000", "x-forwarded-host": "soms.localhost:3000" }))).toBe("soms.localhost:3000");
  });

  it("takes the first value of a forwarded list", () => {
    expect(requestHost(headers({ host: "x.vercel.app", "x-forwarded-host": " soms.assetnxg.app , proxy.internal" }))).toBe("soms.assetnxg.app");
  });

  it("falls back to host", () => {
    expect(requestHost(headers({ host: "pms.assetnxg.app" }))).toBe("pms.assetnxg.app");
    expect(requestHost(headers({ host: "pms.assetnxg.app", "x-forwarded-host": "" }))).toBe("pms.assetnxg.app");
  });

  it("is null without either", () => {
    expect(requestHost(headers({}))).toBeNull();
  });
});
