import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const approveIdentity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string().uuid(), note: z.string().max(1000), savedToDevice: z.boolean(), retry: z.boolean() }))
  .handler(async ({ data, context }) => {
    const { approveAndCleanupIdentity, identityReviewPorts } = await import("@/lib/identity-review.server");
    return approveAndCleanupIdentity(data.id, data.note, data.savedToDevice, data.retry, identityReviewPorts(context.supabase, context.userId));
  });

export const listIdentityReviews = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ status: z.enum(["pending", "approved", "reupload"]), page: z.number().int().min(0).max(100000) }))
  .handler(async ({ data, context }) => {
    const permission = await context.supabase.rpc("can_support", { _user_id: context.userId });
    if (permission.error || !permission.data) throw new Error("FORBIDDEN|Identity review permission required.");
    const result = await context.supabase.from("identity_verifications")
      .select("*, profiles(full_name, username)", { count: "exact" })
      .eq("status", data.status).order("created_at", { ascending: true }).order("id")
      .range(data.page * 20, data.page * 20 + 19);
    if (result.error) throw new Error(result.error.message);
    return { rows: result.data, count: result.count ?? 0 };
  });