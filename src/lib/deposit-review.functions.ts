import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const depositInput = z.object({ id: z.string().uuid() });

export const reviewDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(depositInput.extend({ decision: z.enum(["approve", "reject", "under_review"]), note: z.string().max(4000) }))
  .handler(async ({ data, context }) => {
    const { reviewDepositReceipt } = await import("@/lib/deposit-review.server");
    return reviewDepositReceipt(data.id, data.decision, data.note, {
      canFinance: async () => {
        const result = await context.supabase.rpc("can_finance", { _user_id: context.userId });
        return !result.error && result.data === true;
      },
      review: async (id, decision, note) => {
        const { error } = await context.supabase.rpc("admin_review_deposit", { _id: id, _decision: decision, _note: note });
        if (error) throw new Error(error.message);
      },
      receipt: async (id) => {
        const { data: receipt, error } = await context.supabase.from("deposits").select("status, slip_path, user_id").eq("id", id).single();
        if (error || !receipt) throw new Error("NOT_FOUND|Deposit not found");
        return receipt;
      },
      remove: async (path) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await supabaseAdmin.storage.from("payment-slips").remove([path]);
        return !error;
      },
    });
  });

export const cleanupDepositSlip = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(depositInput)
  .handler(async ({ data, context }) => {
    const { retryDepositReceiptCleanup } = await import("@/lib/deposit-review.server");
    return retryDepositReceiptCleanup(data.id, {
      canFinance: async () => {
        const result = await context.supabase.rpc("can_finance", { _user_id: context.userId });
        return !result.error && result.data === true;
      },
      review: async () => { throw new Error("INVALID|Cleanup cannot change deposit records"); },
      receipt: async (id) => {
        const { data: receipt, error } = await context.supabase.from("deposits").select("status, slip_path, user_id").eq("id", id).single();
        if (error || !receipt) throw new Error("NOT_FOUND|Deposit not found");
        return receipt;
      },
      remove: async (path) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await supabaseAdmin.storage.from("payment-slips").remove([path]);
        return !error;
      },
    });
  });