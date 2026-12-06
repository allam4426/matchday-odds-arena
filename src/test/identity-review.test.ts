import { describe, expect, it, vi } from "vitest";
import { approveAndCleanupIdentity, type IdentityReviewPorts } from "@/lib/identity-review.server";

function ports(): IdentityReviewPorts {
  return {
    authorize: vi.fn(async () => true),
    approve: vi.fn(async () => {}),
    record: vi.fn(async () => ({ status: "approved", user_id: "owner", front_path: "owner/front.jpg", back_path: "owner/back.jpg", documents_removed_at: null })),
    remove: vi.fn(async () => true),
    markRemoved: vi.fn(async () => {}),
  };
}

describe("Identity document retention", () => {
  it("requires device-save confirmation before approval or deletion", async () => {
    const p = ports();
    await expect(approveAndCleanupIdentity("id", "", false, false, p)).rejects.toThrow("Save all identity documents");
    expect(p.approve).not.toHaveBeenCalled();
    expect(p.remove).not.toHaveBeenCalled();
  });
  it("removes both document files only after approval and keeps the verification record", async () => {
    const p = ports();
    p.remove = vi.fn(async () => { expect(p.approve).toHaveBeenCalledWith("id", "checked"); return true; });
    expect(await approveAndCleanupIdentity("id", "checked", true, false, p)).toEqual({ cleanupComplete: true });
    expect(p.remove).toHaveBeenCalledWith(["owner/front.jpg", "owner/back.jpg"]);
    expect(p.markRemoved).toHaveBeenCalledWith("id");
  });
  it("never deletes documents if approval fails", async () => {
    const p = ports();
    p.approve = vi.fn(async () => { throw new Error("RPC failed"); });
    await expect(approveAndCleanupIdentity("id", "", true, false, p)).rejects.toThrow("RPC failed");
    expect(p.remove).not.toHaveBeenCalled();
  });
  it("requires support authorization even for cleanup retries", async () => {
    const p = ports(); p.authorize = vi.fn(async () => false);
    await expect(approveAndCleanupIdentity("id", "", true, true, p)).rejects.toThrow("FORBIDDEN");
    expect(p.record).not.toHaveBeenCalled();
  });
  it("keeps a successful approval final and allows deletion retry without a second review", async () => {
    const p = ports(); p.remove = vi.fn(async () => false);
    expect(await approveAndCleanupIdentity("id", "", true, false, p)).toEqual({ cleanupComplete: false });
    expect(p.markRemoved).not.toHaveBeenCalled();
    p.remove = vi.fn(async () => true);
    expect(await approveAndCleanupIdentity("id", "", true, true, p)).toEqual({ cleanupComplete: true });
    expect(p.approve).toHaveBeenCalledTimes(1);
  });
  it("does not remove unapproved files on a retry", async () => {
    const p = ports(); p.record = vi.fn(async () => ({ status: "pending", user_id: "owner", front_path: "owner/front.jpg", back_path: null, documents_removed_at: null }));
    expect(await approveAndCleanupIdentity("id", "", true, true, p)).toEqual({ cleanupComplete: false });
    expect(p.remove).not.toHaveBeenCalled();
  });
  it("rejects paths outside the document owner's folder", async () => {
    const p = ports(); p.record = vi.fn(async () => ({ status: "approved", user_id: "owner", front_path: "other/front.jpg", back_path: null, documents_removed_at: null }));
    expect(await approveAndCleanupIdentity("id", "", true, true, p)).toEqual({ cleanupComplete: false });
    expect(p.remove).not.toHaveBeenCalled();
  });
  it("treats already completed cleanup as a safe no-op", async () => {
    const p = ports(); p.record = vi.fn(async () => ({ status: "approved", user_id: "owner", front_path: "owner/front.jpg", back_path: null, documents_removed_at: "2026-12-06T03:22:00Z" }));
    expect(await approveAndCleanupIdentity("id", "", true, true, p)).toEqual({ cleanupComplete: true });
    expect(p.remove).not.toHaveBeenCalled();
  });
});