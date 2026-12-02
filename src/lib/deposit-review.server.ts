export type DepositDecision = "approve" | "reject" | "under_review";

type DepositReceipt = { status: string; slip_path: string; user_id: string };
export type DepositReviewPorts = {
  canFinance: () => Promise<boolean>;
  review: (id: string, decision: DepositDecision, note: string) => Promise<void>;
  receipt: (id: string) => Promise<DepositReceipt>;
  remove: (path: string) => Promise<boolean>;
};

async function cleanup(id: string, ports: DepositReviewPorts) {
  const deposit = await ports.receipt(id);
  if (deposit.status !== "approved" && deposit.status !== "rejected") {
    throw new Error("INVALID|Only approved or rejected deposit slips can be removed");
  }
  if (!deposit.slip_path) return { cleanupComplete: true };
  // Read the path from the deposit, never from caller input; constrain it to its owner.
  if (!deposit.slip_path.startsWith(`${deposit.user_id}/`) || deposit.slip_path.split("/").some((part) => part === ".." || part === "." || !part)) {
    return { cleanupComplete: false };
  }
  try {
    return { cleanupComplete: await ports.remove(deposit.slip_path) };
  } catch {
    return { cleanupComplete: false };
  }
}

export async function reviewDepositReceipt(id: string, decision: DepositDecision, note: string, ports: DepositReviewPorts) {
  if (!await ports.canFinance()) throw new Error("FORBIDDEN|Finance permission required");
  // The atomic financial RPC must succeed before any receipt is removed.
  await ports.review(id, decision, note);
  if (decision === "under_review") return { cleanupComplete: true };
  // A cleanup failure must not make a successful financial decision look unsuccessful.
  try {
    return await cleanup(id, ports);
  } catch {
    return { cleanupComplete: false };
  }
}

export async function retryDepositReceiptCleanup(id: string, ports: DepositReviewPorts) {
  if (!await ports.canFinance()) throw new Error("FORBIDDEN|Finance permission required");
  return cleanup(id, ports);
}