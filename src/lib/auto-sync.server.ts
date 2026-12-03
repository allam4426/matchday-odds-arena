import { AUTO_SYNC_INTERVAL_MS } from "@/lib/auto-sync";

/**
 * Visitor-driven background sync with football-data.org.
 * Any open page asks for a refresh; at most one sync runs per interval,
 * claimed atomically in system_settings so concurrent visitors never double-sync.
 */
export const AUTO_SYNC_INTERVAL_SEC = AUTO_SYNC_INTERVAL_MS / 1000;
const CLAIM_KEY = "auto_sync_claim";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = import("@supabase/supabase-js").SupabaseClient<any>;

/** Returns true when this caller won the right to sync now. */
export async function claimSyncSlot(db: Db, now = new Date(), intervalSec = AUTO_SYNC_INTERVAL_SEC): Promise<boolean> {
  const cutoff = new Date(now.getTime() - intervalSec * 1000).toISOString();
  // Seed the claim row once (old timestamp so the first caller wins).
  await db
    .from("system_settings")
    .upsert({ key: CLAIM_KEY, value: {}, updated_at: new Date(0).toISOString() }, { onConflict: "key", ignoreDuplicates: true });
  const { data, error } = await db
    .from("system_settings")
    .update({ value: { at: now.toISOString() }, updated_at: now.toISOString() })
    .eq("key", CLAIM_KEY)
    .lt("updated_at", cutoff)
    .select("key");
  if (error) throw new Error(error.message);
  return (data?.length ?? 0) > 0;
}

export async function runAutoSync(): Promise<{ ran: boolean; settled?: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as Db;
  if (!(await claimSyncSlot(db))) return { ran: false };
  const { syncLiveMatches, syncStandings } = await import("@/lib/football-data.server");
  const r = await syncLiveMatches();
  // Refresh one league table per run so odds stay current without spending the API quota.
  await syncStandings(1).catch((e) => console.error("auto standings sync failed", e));
  return { ran: true, settled: Number((r as Record<string, unknown>).bets_settled ?? 0) };
}
