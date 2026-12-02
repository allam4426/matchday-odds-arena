import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { parseRpcError } from "@/lib/betting";
import { formatMoney } from "@/lib/money";

export const Route = createFileRoute("/_authenticated/admin/players")({
  head: () => ({
    meta: [
      { title: "Players & Balances | Pitchside Admin" },
      { name: "description", content: "Player balances and account status." },
      { property: "og:title", content: "Players & Balances | Pitchside Admin" },
      { property: "og:description", content: "Player balances and account status." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: PlayersPage,
});

type Status = "active" | "suspended" | "closed";

function PlayersPage() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const balances = useQuery({
    queryKey: ["admin-player-balances"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_player_balances");
      if (error) throw error;
      return data ?? [];
    },
  });
  const statuses = useQuery({
    queryKey: ["admin-player-status"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, status");
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((p) => [p.id, p.status]));
    },
  });

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (balances.data ?? []).filter(
      (r) => !s || [r.username, r.full_name, r.email].some((v) => v?.toLowerCase().includes(s)),
    );
  }, [balances.data, q]);

  async function setStatus(user: string, status: Status) {
    if (status === "closed" && !confirm("Close this account? The player will no longer be able to log in.")) return;
    const { error } = await supabase.rpc("admin_set_user_status", { _user: user, _status: status, _note: "Set from Players desk" });
    if (error) return toast.error(parseRpcError(error).message);
    toast.success(`Account ${status === "active" ? "reactivated" : status}`);
    qc.invalidateQueries({ queryKey: ["admin-player-status"] });
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <h1 className="font-display truncate text-2xl font-black uppercase">Players & balances</h1>
        <Input placeholder="Search players" value={q} onChange={(e) => setQ(e.target.value)} className="w-48" />
      </div>
      {balances.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : balances.error ? (
        <p className="text-sm text-destructive">{parseRpcError(balances.error).message}</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No players found.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-3">Player</th>
                <th className="p-3 text-right">Balance</th>
                <th className="p-3 text-right">Pending withdrawal</th>
                <th className="p-3 text-right">Open stakes</th>
                <th className="p-3 text-right">Deposits</th>
                <th className="p-3">Status</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const st = statuses.data?.[r.user_id] ?? "active";
                return (
                  <tr key={r.user_id} className="border-t border-border">
                    <td className="p-3">
                      <p className="font-semibold">{r.full_name}</p>
                      <p className="text-xs text-muted-foreground">@{r.username} · {r.email}</p>
                    </td>
                    <td className="p-3 text-right font-bold tabular-nums">{formatMoney(r.balance_minor, r.currency)}</td>
                    <td className="p-3 text-right tabular-nums">{formatMoney(r.reserved_minor, r.currency)}</td>
                    <td className="p-3 text-right tabular-nums">{formatMoney(r.open_stakes_minor, r.currency)}</td>
                    <td className="p-3 text-right tabular-nums">{r.deposits_count}</td>
                    <td className="p-3 capitalize">{st.replace("_", " ")}</td>
                    <td className="p-3">
                      <div className="flex justify-end gap-2">
                        {st === "active" ? (
                          <Button size="sm" variant="outline" onClick={() => setStatus(r.user_id, "suspended")}>Suspend</Button>
                        ) : (
                          <Button size="sm" onClick={() => setStatus(r.user_id, "active")}>Reactivate</Button>
                        )}
                        {st !== "closed" && (
                          <Button size="sm" variant="destructive" onClick={() => setStatus(r.user_id, "closed")}>Close</Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
