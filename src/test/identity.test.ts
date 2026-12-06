import { describe, expect, it } from "vitest";
import { canReviewIdentity, canSubmitIdentity, identityFileError, IDENTITY_MAX_BYTES } from "@/lib/identity";

describe("identity verification safeguards", () => {
  it("accepts a PDF up to 10 MB and rejects larger files", () => {
    expect(identityFileError({ size: IDENTITY_MAX_BYTES, type: "application/pdf" })).toBeNull();
    expect(identityFileError({ size: IDENTITY_MAX_BYTES + 1, type: "application/pdf" })).not.toBeNull();
  });
  it("rejects executable uploads", () => {
    expect(identityFileError({ size: 100, type: "application/javascript" })).not.toBeNull();
  });
  it("only support and super admins review identities", () => {
    expect(canReviewIdentity(["support_agent"])).toBe(true);
    expect(canReviewIdentity(["super_admin"])).toBe(true);
    expect(canReviewIdentity(["finance_admin", "auditor", "sports_trader"])).toBe(false);
  });
  it("allows first upload or requested replacement, not pending or approved", () => {
    expect(canSubmitIdentity(undefined)).toBe(true);
    expect(canSubmitIdentity("reupload")).toBe(true);
    expect(canSubmitIdentity("pending")).toBe(false);
    expect(canSubmitIdentity("approved")).toBe(false);
  });
});