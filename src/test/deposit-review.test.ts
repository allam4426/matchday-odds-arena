import { describe, expect, it, vi } from "vitest";
import { reviewDepositReceipt, retryDepositReceiptCleanup, type DepositReviewPorts } from "@/lib/deposit-review.server";

function ports(status = "approved"): DepositReviewPorts {
  return {
    canFinance: vi.fn(async () => true),
    review: vi.fn(async () => {}),
    receipt: vi.fn(async () => ({ status, slip_path: "player-1/slip.png", user_id: "player-1" })),
    remove: vi.fn(async () => true),
  };
}

describe("deposit receipt cleanup", () => {
  it.each(["approve", "reject"] as const)("removes the image only after successful %s, leaving the deposit record intact", async (decision) => {
    const p = ports(decision === "approve" ? "approved" : "rejected");
    const order: string[] = [];
    p.review = vi.fn(async () => { order.push("review"); });
    p.remove = vi.fn(async () => { order.push("remove"); return true; });
    expect(await reviewDepositReceipt("deposit-1", decision, "Checked", p)).toEqual({ cleanupComplete: true });
    expect(order).toEqual(["review", "remove"]);
    expect(p.remove).toHaveBeenCalledWith("player-1/slip.png");
    expect(p.review).toHaveBeenCalledExactlyOnceWith("deposit-1", decision, "Checked");
  });
  it("keeps the image while under review", async () => {
    const p = ports("under_review");
    await reviewDepositReceipt("deposit-1", "under_review", "", p);
    expect(p.remove).not.toHaveBeenCalled();
  });
  it("keeps the image when a financial decision fails", async () => {
    const p = ports();
    p.review = vi.fn(async () => { throw new Error("Decision failed"); });
    await expect(reviewDepositReceipt("deposit-1", "approve", "", p)).rejects.toThrow("Decision failed");
    expect(p.remove).not.toHaveBeenCalled();
  });
  it("denies non-finance staff before reviewing or accessing the image", async () => {
    const p = ports();
    p.canFinance = vi.fn(async () => false);
    await expect(reviewDepositReceipt("deposit-1", "approve", "", p)).rejects.toThrow("FORBIDDEN");
    await expect(retryDepositReceiptCleanup("deposit-1", p)).rejects.toThrow("FORBIDDEN");
    expect(p.review).not.toHaveBeenCalled();
    expect(p.receipt).not.toHaveBeenCalled();
    expect(p.remove).not.toHaveBeenCalled();
  });
  it("reports cleanup failure separately and retries without crediting twice", async () => {
    const p = ports();
    p.remove = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    expect(await reviewDepositReceipt("deposit-1", "approve", "", p)).toEqual({ cleanupComplete: false });
    expect(await retryDepositReceiptCleanup("deposit-1", p)).toEqual({ cleanupComplete: true });
    expect(p.review).toHaveBeenCalledTimes(1);
  });
  it("rejects cleanup for pending deposits", async () => {
    const p = ports("pending");
    await expect(retryDepositReceiptCleanup("deposit-1", p)).rejects.toThrow("Only approved or rejected");
    expect(p.remove).not.toHaveBeenCalled();
  });
  it("does not delete a path outside the deposit owner's folder", async () => {
    const p = ports();
    p.receipt = vi.fn(async () => ({ status: "approved", slip_path: "other-player/slip.png", user_id: "player-1" }));
    expect(await retryDepositReceiptCleanup("deposit-1", p)).toEqual({ cleanupComplete: false });
    expect(p.remove).not.toHaveBeenCalled();
  });
  it("handles crypto deposits without an optional screenshot", async () => {
    const p = ports();
    p.receipt = vi.fn(async () => ({ status: "approved", slip_path: "", user_id: "player-1" }));
    expect(await reviewDepositReceipt("deposit-1", "approve", "", p)).toEqual({ cleanupComplete: true });
    expect(p.remove).not.toHaveBeenCalled();
  });
});