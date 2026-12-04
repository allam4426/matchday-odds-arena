import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { Send } from "lucide-react";
import { toast } from "sonner";

import { MessageBubble, type SupportMessage } from "@/components/support/SupportChat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { parseRpcError } from "@/lib/betting";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/support")({
  head: () => ({
    meta: [
      { title: "Support Chat | Pitchside Admin" },
      { name: "description", content: "Reply to player support chats." },
      { property: "og:title", content: "Support Chat | Pitchside Admin" },
      { property: "og:description", content: "Reply to player support chats." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: SupportDesk,
});

const STATUS_LABEL: Record<string, string> = { waiting: "Needs agent", agent: "With agent", bot: "Assistant", closed: "Closed" };

function SupportDesk() {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  const threads = useQuery({
    queryKey: ["admin-support-threads", showClosed],
    refetchInterval: 5000,
    queryFn: async () => {
      let q = supabase.from("support_threads").select("id, user_id, status, subject, updated_at").order("updated_at", { ascending: false }).limit(100);
      q = showClosed ? q.eq("status", "closed") : q.neq("status", "closed");
      const { data, error } = await q;
      if (error) throw error;
      const ids = [...new Set(data.map((t) => t.user_id))];
      const { data: profiles } = ids.length
        ? await supabase.from("profiles").select("id, username, full_name, email").in("id", ids)
        : { data: [] };
      const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
      const order = { waiting: 0, agent: 1, bot: 2, closed: 3 } as Record<string, number>;
      return data
        .map((t) => ({ ...t, profile: byId.get(t.user_id) }))
        .sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9));
    },
  });

  const current = threads.data?.find((t) => t.id === selected);

  const messages = useQuery({
    queryKey: ["admin-support-messages", selected],
    enabled: !!selected,
    refetchInterval: 4000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_messages")
        .select("id, sender, body, created_at")
        .eq("thread_id", selected!)
        .order("created_at");
      if (error) throw error;
      return data as SupportMessage[];
    },
  });

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.data?.length]);

  async function refresh() {
    await qc.invalidateQueries({ queryKey: ["admin-support-threads"] });
    await qc.invalidateQueries({ queryKey: ["admin-support-messages"] });
  }

  async function reply() {
    if (!selected || !text.trim()) return;
    const { error } = await supabase.rpc("support_send", { _thread: selected, _body: text.trim(), _as: "agent" });
    if (error) return toast.error(parseRpcError(error).message);
    setText("");
    refresh();
  }

  async function close() {
    if (!selected) return;
    const { error } = await supabase.rpc("support_close", { _thread: selected });
    if (error) return toast.error(parseRpcError(error).message);
    toast.success("Chat closed");
    setSelected(null);
    refresh();
  }

  const waiting = (threads.data ?? []).filter((t) => t.status === "waiting").length;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-black uppercase">Support chat</h1>
        {waiting > 0 && <span className="rounded-full bg-warning/20 px-2 py-0.5 text-xs font-bold text-warning">{waiting} waiting</span>}
        <button type="button" onClick={() => { setShowClosed((v) => !v); setSelected(null); }} className="ml-auto text-sm text-primary">
          {showClosed ? "Show open chats" : "Show closed chats"}
        </button>
      </div>
      <div className="grid gap-4 md:grid-cols-[300px_minmax(0,1fr)]">
        <div className="max-h-[70vh] overflow-y-auto rounded-lg border border-border bg-card">
          {threads.isLoading && <p className="p-4 text-sm text-muted-foreground">Loading…</p>}
          {threads.data?.length === 0 && <p className="p-4 text-sm text-muted-foreground">No {showClosed ? "closed" : "open"} chats.</p>}
          {threads.data?.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSelected(t.id)}
              className={cn("block w-full border-b border-border p-3 text-left hover:bg-surface", selected === t.id && "bg-surface")}
            >
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                  {t.profile?.username || t.profile?.full_name || t.profile?.email || "Player"}
                </span>
                <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase", t.status === "waiting" ? "bg-warning/20 text-warning" : "bg-muted text-muted-foreground")}>
                  {STATUS_LABEL[t.status] ?? t.status}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{t.subject || "No message yet"}</p>
              <p className="text-[10px] text-muted-foreground">{formatDistanceToNow(new Date(t.updated_at), { addSuffix: true })}</p>
            </button>
          ))}
        </div>
        <div className="flex h-[70vh] flex-col rounded-lg border border-border bg-card">
          {!current ? (
            <p className="m-auto text-sm text-muted-foreground">Pick a chat to read and reply.</p>
          ) : (
            <>
              <div className="flex items-center gap-2 border-b border-border p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{current.profile?.username || current.profile?.full_name || "Player"}</p>
                  <p className="truncate text-xs text-muted-foreground">{current.profile?.email}</p>
                </div>
                {current.status !== "closed" && (
                  <Button size="sm" variant="outline" onClick={close}>End chat</Button>
                )}
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto p-3">
                {(messages.data ?? []).map((m) => (
                  <MessageBubble key={m.id} m={m} mine={m.sender === "agent"} />
                ))}
                <div ref={endRef} />
              </div>
              {current.status !== "closed" && (
                <form className="flex gap-2 border-t border-border p-2" onSubmit={(e) => { e.preventDefault(); reply(); }}>
                  <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Reply to player…" aria-label="Reply" maxLength={2000} />
                  <Button type="submit" size="icon" aria-label="Send reply" disabled={!text.trim()}>
                    <Send className="h-4 w-4" />
                  </Button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
