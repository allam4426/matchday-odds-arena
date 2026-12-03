import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { format } from "date-fns";
import { toast } from "sonner";
import { Download, RefreshCw } from "lucide-react";

import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { parseRpcError } from "@/lib/betting";
import { downloadCsv } from "@/lib/csv";
import { cleanupDepositSlip, reviewDeposit } from "@/lib/deposit-review.functions";
import { Money } from "@/components/Money";
import { useSettings } from "@/lib/settings";
import { DEPOSIT_STATUS_LABEL } from "@/lib/wallet";

export const Route = createFileRoute("/_authenticated/admin/deposits")({
  head: () => ({ meta: [
    { title: "Deposit Reviews | Pitchside Admin" },
    { name: "description", content: "Review deposits, save payment receipts and manage verified wallet credits." },
    { property: "og:title", content: "Deposit Reviews | Pitchside Admin" },
    { property: "og:description", content: "Review deposits and payment receipts in the Pitchside back office." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: AdminDeposits,
});

type Row = {
  id: string;
  reference: string;
  amount_minor: number;
  bank_reference: string;
  slip_path: string;
  user_note: string | null;
  status: string;
  flagged_duplicate: boolean;
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  method: string;
  crypto_symbol: string | null;
  crypto_network: string | null;
  crypto_amount: number | null;
  crypto_rate: number | null;
  profile: { username: string; email: string | null } | null;
};

function AdminDeposits() {
  const { can } = useAuth();
  const { currency } = useSettings();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<"open" | "all">("open");
  const [active, setActive] = useState<Row | null>(null);
  const [slipUrl, setSlipUrl] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [slipState, setSlipState] = useState<"loading" | "ready" | "absent" | "error" | "removed">("absent");
  const [cleanupPending, setCleanupPending] = useState(false);
  const requestId = useRef(0);
  const review = useServerFn(reviewDeposit);
  const cleanup = useServerFn(cleanupDepositSlip);

  const { data } = useQuery({
    queryKey: ["admin", "deposits", filter],
    queryFn: async () => {
      let q = supabase.from("deposits").select("*, profile:profiles(username, email)").order("created_at", { ascending: false }).limit(300);
      if (filter === "open") q = q.in("status", ["pending", "under_review"]);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as Row[];
    },
  });

  async function open(r: Row) {
    const currentRequest = ++requestId.current;
    setActive(r);
    setNote("");
    setVerified(false);
    setSlipUrl(null);
    setCleanupPending(false);
    if (!r.slip_path) { setSlipState("absent"); return; }
    setSlipState("loading");
    try {
      const { data, error } = await supabase.storage.from("payment-slips").createSignedUrl(r.slip_path, 300);
      if (currentRequest !== requestId.current) return;
      if (error || !data?.signedUrl) {
        const missing = error && /not found|does not exist/i.test(error.message);
        setSlipState(missing && (r.status === "approved" || r.status === "rejected") ? "removed" : "error");
        return;
      }
      setSlipUrl(data.signedUrl);
      setSlipState("ready");
    } catch {
      if (currentRequest === requestId.current) setSlipState("error");
    }
  }

  async function downloadSlip() {
    if (!active || !active.slip_path || downloading) return;
    setDownloading(true);
    try {
      const { data, error } = await supabase.storage.from("payment-slips").download(active.slip_path);
      if (error || !data) throw error ?? new Error("Receipt unavailable");
      const url = URL.createObjectURL(data);
      const link = document.createElement("a");
      link.href = url;
      const extension = active.slip_path.split(".").pop();
      link.download = `${active.reference.replace(/[^a-zA-Z0-9_-]/g, "_")}-slip.${extension && /^[a-zA-Z0-9]+$/.test(extension) ? extension : "bin"}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      toast.error("Could not download slip", { description: "Try again before approving or rejecting this deposit." });
    } finally { setDownloading(false); }
  }

  async function decide(decision: "under_review" | "approve" | "reject") {
    if (!active || busy || downloading) return;
    if (decision === "approve" && !verified) return;
    if (decision === "reject" && !note.trim()) return toast.error("Enter a rejection reason.");
    setBusy(true);
    try {
      const result = await review({ data: { id: active.id, decision, note } });
      toast.success(decision === "approve" ? "Deposit approved and credited" : decision === "reject" ? "Deposit rejected" : "Marked under review");
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
      void queryClient.invalidateQueries({ queryKey: ["wallet"] });
      if (!result.cleanupComplete) {
        setActive({ ...active, status: decision === "approve" ? "approved" : "rejected", review_note: note });
        setCleanupPending(true);
        toast.warning("Deposit reviewed, but slip removal failed", { description: "Your financial record is saved. Retry removing the slip." });
      } else {
        requestId.current++;
        setActive(null);
      }
    } catch (error) {
      toast.error(parseRpcError(error).message);
    } finally { setBusy(false); }
  }

  async function retryCleanup() {
    if (!active || busy || downloading) return;
    setBusy(true);
    try {
      const result = await cleanup({ data: { id: active.id } });
      if (!result.cleanupComplete) throw new Error("Receipt removal failed. Please retry.");
      setCleanupPending(false);
      setSlipState("removed");
      setSlipUrl(null);
      toast.success("Slip removed; deposit record kept");
    } catch (error) { toast.error(parseRpcError(error).message); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-3xl font-black uppercase">Deposits</h1>
        <div className="flex gap-2">
          <Button variant={filter === "open" ? "default" : "secondary"} size="sm" onClick={() => setFilter("open")}>Open</Button>
          <Button variant={filter === "all" ? "default" : "secondary"} size="sm" onClick={() => setFilter("all")}>All</Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              downloadCsv("deposits.csv", (data ?? []).map((r) => ({
                reference: r.reference, user: r.profile?.username, amount: (r.amount_minor / 100).toFixed(2), bank_reference: r.bank_reference,
                status: r.status, duplicate: r.flagged_duplicate, created_at: r.created_at, reviewed_at: r.reviewed_at, note: r.review_note,
              })))
            }
          >
            Export CSV
          </Button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-surface text-left text-xs uppercase text-muted-foreground">
            <tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">User</th><th className="px-3 py-2">Amount</th><th className="px-3 py-2">Reference / TXID</th><th className="px-3 py-2">Status</th><th className="px-3 py-2" /></tr>
          </thead>
          <tbody className="divide-y divide-border">
            {(data ?? []).length === 0 && <tr><td colSpan={6} className="p-4 text-muted-foreground">No deposits.</td></tr>}
            {(data ?? []).map((r) => (
              <tr key={r.id}>
                <td className="px-3 py-2 text-xs">{format(new Date(r.created_at), "d MMM HH:mm")}</td>
                <td className="px-3 py-2">{r.profile?.username}<span className="block text-xs text-muted-foreground">{r.profile?.email}</span></td>
                <td className="px-3 py-2 font-mono font-semibold"><Money minor={r.amount_minor} currency={currency} /></td>
                <td className="px-3 py-2 font-mono text-xs">{r.method === "crypto" && <span className="mr-1 rounded bg-primary/15 px-1 py-0.5 font-sans text-[10px] font-bold text-primary">{r.crypto_amount} {r.crypto_symbol}</span>}<span className="break-all">{r.bank_reference}</span>{r.flagged_duplicate && <span className="ml-1 font-sans font-semibold text-destructive">Duplicate ref</span>}</td>
                <td className="px-3 py-2"><StatusBadge status={r.status} label={DEPOSIT_STATUS_LABEL[r.status]} /></td>
                <td className="px-3 py-2 text-right"><Button size="sm" variant="secondary" onClick={() => open(r)}>Review</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={!!active} onOpenChange={(o) => { if (!o && !busy && !downloading) { requestId.current++; setActive(null); } }}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>Deposit {active?.reference}</DialogTitle></DialogHeader>
          {active && (
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <p>User: <b>{active.profile?.username}</b></p>
                <p>Amount: <b className="font-mono"><Money minor={active.amount_minor} currency={currency} /></b></p>
                <p className="min-w-0 break-all">{active.method === "crypto" ? "TXID" : "Bank ref"}: <b className="font-mono">{active.bank_reference}</b></p>
                <p>Status: <StatusBadge status={active.status} /></p>
              </div>
              {active.method === "crypto" && (
                <div className="rounded border border-primary/30 bg-primary/5 p-2 text-xs">
                  <p>Crypto: <b className="font-mono">{active.crypto_amount} {active.crypto_symbol}</b> on <b>{active.crypto_network}</b> at {active.crypto_rate} {currency} each</p>
                  <p className="mt-1 text-muted-foreground">Check the TXID on the {active.crypto_network} blockchain explorer: it must reach your wallet with this amount before you approve.</p>
                </div>
              )}
              {active.flagged_duplicate && <p className="rounded bg-destructive/10 p-2 text-destructive">Another request uses this bank reference. Check for a reused slip.</p>}
              {active.user_note && <p className="text-muted-foreground">Customer note: {active.user_note}</p>}
              <div className="rounded border border-border bg-surface p-2">
                {slipState === "ready" && slipUrl ? (
                  active.slip_path.endsWith(".pdf") ? (
                    <a href={slipUrl} target="_blank" rel="noreferrer" className="text-primary underline">Open PDF slip</a>
                  ) : (
                    <img src={slipUrl} alt="Payment slip" className="max-h-80 w-full object-contain" onError={() => setSlipState("error")} />
                  )
                ) : <p className="text-muted-foreground">{slipState === "loading" ? "Loading slip…" : slipState === "removed" ? "Slip removed after review. Deposit record retained." : slipState === "absent" ? "No receipt was uploaded." : "Receipt unavailable or already removed."}</p>}
              </div>
              {active.slip_path && slipState !== "removed" && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" disabled={busy || downloading || slipState === "loading"} onClick={downloadSlip}>
                    <Download className="mr-2 h-4 w-4" />{downloading ? "Downloading…" : "Download Slip"}
                  </Button>
                  {slipState === "error" && <Button variant="ghost" size="sm" disabled={busy || downloading} onClick={() => open(active)}><RefreshCw className="mr-2 h-4 w-4" />Reload slip</Button>}
                </div>
              )}
              {(active.status === "pending" || active.status === "under_review") && active.slip_path && <p className="text-xs text-muted-foreground">Save the slip before approval or rejection. It will then be removed from storage; the deposit record stays.</p>}
              {can("finance") && active.slip_path && (active.status === "approved" || active.status === "rejected") && slipState !== "removed" && (
                <div className="space-y-2">
                  {cleanupPending && <p role="alert" className="text-warning">Deposit reviewed. The slip still needs to be removed.</p>}
                  <Button variant="outline" size="sm" disabled={busy || downloading} onClick={retryCleanup}><RefreshCw className="mr-2 h-4 w-4" />{busy ? "Removing…" : "Retry slip cleanup"}</Button>
                </div>
              )}
              {(active.status === "pending" || active.status === "under_review") && can("finance") ? (
                <>
                  <Textarea disabled={busy} maxLength={4000} placeholder="Review note (required to reject)" value={note} onChange={(e) => setNote(e.target.value)} />
                  <label className="flex items-center gap-2 text-xs">
                    <Checkbox disabled={busy} checked={verified} onCheckedChange={(v) => setVerified(v === true)} />
                    I have matched this transfer against the bank statement (not just the slip).
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button disabled={busy || downloading} variant="secondary" onClick={() => decide("under_review")}>Mark under review</Button>
                    <Button disabled={busy || downloading} variant="destructive" onClick={() => decide("reject")}>Reject</Button>
                    <Button disabled={!verified || busy || downloading} onClick={() => decide("approve")}>{busy ? "Saving…" : "Approve & credit"}</Button>
                  </div>
                </>
              ) : (
                active.review_note && <p className="text-muted-foreground">Review note: {active.review_note}</p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
