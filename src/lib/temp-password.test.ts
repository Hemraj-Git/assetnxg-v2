import { describe, expect, it } from "vitest";
import { signInDetailsEmail } from "./emails/sign-in-details";
import { passwordAcceptable } from "./password-rules";
import { accountDetailsText, makeTempPassword, tempPasswordState, type AccountDetails } from "./temp-password";

describe("makeTempPassword", () => {
  it("meets every password rule, without look-alike characters", () => {
    for (let i = 0; i < 200; i++) {
      const p = makeTempPassword({ email: "ravi.kumar@college.edu", name: "Ravi Kumar" });
      expect(p).toHaveLength(14);
      expect(passwordAcceptable(p, { email: "ravi.kumar@college.edu", name: "Ravi Kumar" })).toBe(true);
      expect(p).not.toMatch(/[0O1lI]/);
    }
  });

  it("is different every time", () => {
    const seen = new Set(Array.from({ length: 50 }, () => makeTempPassword()));
    expect(seen.size).toBe(50);
  });
});

describe("tempPasswordState", () => {
  const now = new Date("2026-11-22T10:00:00Z");
  it("tells whether a temporary password must be replaced or has expired", () => {
    expect(tempPasswordState(null, now)).toBe("none");
    expect(tempPasswordState({ mustSetPassword: false, tempPasswordUntil: null }, now)).toBe("none");
    expect(tempPasswordState({ mustSetPassword: true, tempPasswordUntil: "2026-11-29T10:00:00Z" }, now)).toBe("must_set");
    expect(tempPasswordState({ mustSetPassword: true, tempPasswordUntil: "2026-11-22T09:59:00Z" }, now)).toBe("expired");
  });
});

describe("signInDetailsEmail", () => {
  it("carries the details, with every value escaped", () => {
    const m = signInDetailsEmail({
      orgName: "SoMS <Centurion>",
      personName: "Ravi",
      email: "ravi@college.edu",
      tempPassword: "Ab3#xyZ9&k2?mN",
      signInUrl: "https://soms.assetnxg.app/sign-in",
      validUntil: "29-11-2026",
    });
    expect(m.subject).toBe("Your SoMS <Centurion> account on AssetNXG");
    expect(m.html).toContain("SoMS &lt;Centurion&gt;");
    expect(m.html).not.toContain("<Centurion>");
    expect(m.html).toContain("Ab3#xyZ9&amp;k2?mN");
    expect(m.text).toContain("Temporary password: Ab3#xyZ9&k2?mN");
    expect(m.text).toContain("works until 29-11-2026");
    expect(m.html).toContain('href="https://soms.assetnxg.app/sign-in"');
  });
});

describe("accountDetailsText", () => {
  const account: AccountDetails = {
    kind: "created",
    orgName: "School of Maritime Studies",
    name: "Asha Rao",
    email: "asha@example.edu",
    phone: null,
    roles: "Technician",
    department: null,
    tempPassword: "Kp7#mQ2x$Rt9Ab",
    validUntil: "29-11-2026",
    signInUrl: "https://soms.assetnxg.app/sign-in",
    emailed: false,
  };

  it("has what the person needs to sign in, one per line", () => {
    expect(accountDetailsText(account).split("\n")).toEqual([
      "School of Maritime Studies: your AssetNXG sign-in details",
      "Name: Asha Rao",
      "Sign in at: https://soms.assetnxg.app/sign-in",
      "Email: asha@example.edu",
      "Temporary password: Kp7#mQ2x$Rt9Ab",
      "Works until: 29-11-2026",
      "You'll choose your own password when you first sign in.",
    ]);
  });

  it("leaves out the name when there isn't one", () => {
    expect(accountDetailsText({ ...account, name: null })).not.toContain("Name:");
  });
});
