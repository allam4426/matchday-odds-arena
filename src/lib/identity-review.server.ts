import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export type IdentityReviewPorts = {
  authorize: () => Promise<boolean>;
  approve: (id: string, note: string) => Promise<void>;
  record: (id: string) => Promise<{ status: string; user_id: string; front_path: string; back_path: string | null; documents_removed_at: string | null }>;
  remove: (paths: string[]) => Promise<boolean>;
  markRemoved: (id: string) => Promise<void>;
};

export async function approveAndCleanupIdentity(id: string, note: string, saved: boolean, retry: boolean, ports: IdentityReviewPorts) {
  if (!await ports.authorize()) throw new Error("FORBIDDEN|Identity review permission required.");
  if (!saved) throw new Error("DOWNLOAD|Save all identity documents to your device first.");
  if (!retry) await ports.approve(id, note);
  try {
    const row = await ports.record(id);
    if (row.status !== "approved") throw new Error("INVALID|Only approved identity documents can be removed.");
    if (row.documents_removed_at) return { cleanupComplete: true };
    const paths = [...new Set([row.front_path, row.back_path].filter((path): path is string => !!path))];
    if (!paths.length || paths.some((path) => !path.startsWith(`${row.user_id}/`) || path.split("/").some((part) => !part || part === "." || part === ".."))) return { cleanupComplete: false };
    if (!await ports.remove(paths)) return { cleanupComplete: false };
    await ports.markRemoved(id);
    return { cleanupComplete: true };
  } catch {
    // Approval is already final; retry cleanup without changing the decision.
    return { cleanupComplete: false };
  }
}

export function identityReviewPorts(client: SupabaseClient<Database>, userId: string): IdentityReviewPorts {
  return {
    authorize: async () => {
      const result = await client.rpc("can_support", { _user_id: userId });
      return !result.error && result.data === true;
    },
    approve: async (id, note) => {
      const result = await client.rpc("admin_review_identity", { _id: id, _decision: "approved", _note: note });
      if (result.error) throw new Error(result.error.message);
    },
    record: async (id) => {
      const result = await client.from("identity_verifications").select("status,user_id,front_path,back_path,documents_removed_at").eq("id", id).single();
      if (result.error) throw new Error(result.error.message);
      return result.data;
    },
    remove: async (paths) => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const result = await supabaseAdmin.storage.from("kyc-documents").remove(paths);
      return !result.error;
    },
    markRemoved: async (id) => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const result = await supabaseAdmin.from("identity_verifications").update({ documents_removed_at: new Date().toISOString() }).eq("id", id).eq("status", "approved");
      if (result.error) throw new Error(result.error.message);
    },
  };
}