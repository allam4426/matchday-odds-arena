import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { parseRpcError } from "@/lib/betting";
import { type AppSettings, type CryptoWallet, DEFAULT_MVR_RATE, validateCryptoWallets } from "@/lib/settings";
import { CoinBadge } from "@/components/wallet/CryptoPanels";

const NETWORKS = ["TRC20", "ERC20", "BEP20", "Solana", "Bitcoin"];

const blankWallet = (): CryptoWallet => ({
  id: crypto.randomUUID(),
  name: "USDT Tether",
  symbol: "USDT",
  network: "TRC20",
  address: "",
  min_amount: 10,
  mvr_rate: DEFAULT_MVR_RATE,
  visible: false,
});

/** Admin list of crypto deposit wallets: address, network, minimum, MVR rate and visibility, with a QR preview. */
export function CryptoWalletManager({ settings }: { settings: AppSettings }) {
  const queryClient = useQueryClient();
  const [wallets, setWallets] = useState<CryptoWallet[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => setWallets(settings.crypto_wallets ?? []), [settings.crypto_wallets]);

  const update = (id: string, patch: Partial<CryptoWallet>) => setWallets((l) => l.map((w) => (w.id === id ? { ...w, ...patch } : w)));

  async function save() {
    const cleaned = wallets.map((w) => ({
      ...w,
      name: w.name.trim(),
      symbol: w.symbol.trim().toUpperCase(),
      network: w.network.trim(),
      address: w.address.replace(/\s/g, ""),
      min_amount: Number(w.min_amount),
      mvr_rate: Math.round(Number(w.mvr_rate) * 100) / 100,
    }));
    const problem = validateCryptoWallets(cleaned);
    if (problem) return toast.error(problem);
    setBusy(true);
    const { error } = await supabase.rpc("admin_update_setting", { _key: "crypto_wallets", _value: cleaned });
    setBusy(false);
    if (error) return toast.error(parseRpcError(error).message);
    toast.success("Crypto wallets saved");
    queryClient.invalidateQueries({ queryKey: ["settings"] });
  }

  return (
    <div className="space-y-3 pt-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-semibold">Crypto deposit wallets</h2>
          <p className="text-xs text-muted-foreground">Customers see visible wallets with a QR code, send coins, then submit the TXID for review.</p>
        </div>
        <Button variant="outline" size="sm" className="shrink-0" onClick={() => setWallets((l) => [...l, blankWallet()])}>
          <Plus className="mr-1 h-4 w-4" /> Add wallet
        </Button>
      </div>

      {wallets.length === 0 && <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">No crypto wallets yet.</p>}

      {wallets.map((w) => {
        const address = w.address.replace(/\s/g, "");
        return (
          <div key={w.id} className="space-y-3 rounded-lg border border-border bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                <CoinBadge symbol={w.symbol || "?"} className="h-7 w-7" />
                {w.visible ? <Eye className="h-4 w-4 shrink-0 text-primary" /> : <EyeOff className="h-4 w-4 shrink-0 text-muted-foreground" />}
                <span className="truncate">{w.visible ? "Visible to customers" : "Hidden"}</span>
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <Switch checked={w.visible} onCheckedChange={(v) => update(w.id, { visible: v })} aria-label={`Show ${w.symbol} wallet to customers`} />
                <Button variant="ghost" size="icon" aria-label={`Delete ${w.symbol} wallet`} onClick={() => setWallets((l) => l.filter((x) => x.id !== w.id))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-[1fr_auto]">
              <div className="grid min-w-0 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5"><Label htmlFor={`cw-sym-${w.id}`}>Coin</Label>
                  <Input id={`cw-sym-${w.id}`} maxLength={10} value={w.symbol} onChange={(e) => update(w.id, { symbol: e.target.value })} /></div>
                <div className="space-y-1.5"><Label htmlFor={`cw-name-${w.id}`}>Name</Label>
                  <Input id={`cw-name-${w.id}`} maxLength={40} value={w.name} onChange={(e) => update(w.id, { name: e.target.value })} /></div>
                <div className="space-y-1.5"><Label htmlFor={`cw-net-${w.id}`}>Network</Label>
                  <Input id={`cw-net-${w.id}`} list="crypto-networks" maxLength={20} value={w.network} onChange={(e) => update(w.id, { network: e.target.value })} /></div>
                <div className="space-y-1.5 sm:col-span-3"><Label htmlFor={`cw-addr-${w.id}`}>Wallet address</Label>
                  <Input id={`cw-addr-${w.id}`} className="font-mono text-xs" maxLength={120} value={w.address} onChange={(e) => update(w.id, { address: e.target.value })} /></div>
                <div className="space-y-1.5"><Label htmlFor={`cw-min-${w.id}`}>Minimum ({w.symbol || "coin"})</Label>
                  <Input id={`cw-min-${w.id}`} inputMode="decimal" value={String(w.min_amount)} onChange={(e) => update(w.id, { min_amount: Number(e.target.value) })} /></div>
                <div className="space-y-1.5 sm:col-span-2"><Label htmlFor={`cw-rate-${w.id}`}>MVR credited per 1 {w.symbol || "coin"}</Label>
                  <Input id={`cw-rate-${w.id}`} inputMode="decimal" value={String(w.mvr_rate)} onChange={(e) => update(w.id, { mvr_rate: Number(e.target.value) })} /></div>
              </div>
              <div className="mx-auto flex flex-col items-center gap-1">
                {address.length >= 20 ? (
                  <div className="rounded-lg bg-foreground p-2"><QRCodeSVG value={address} size={112} aria-label={`${w.symbol} address QR preview`} /></div>
                ) : (
                  <div className="flex h-[128px] w-[128px] items-center justify-center rounded-lg border border-dashed border-border p-2 text-center text-[11px] text-muted-foreground">QR appears after you add an address</div>
                )}
                <span className="text-[10px] uppercase text-muted-foreground">Customer QR</span>
              </div>
            </div>
          </div>
        );
      })}
      <datalist id="crypto-networks">{NETWORKS.map((n) => <option key={n} value={n} />)}</datalist>
      <Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save crypto wallets"}</Button>
    </div>
  );
}
