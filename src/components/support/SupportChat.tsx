import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Headset, MessageCircle, Send, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { parseRpcError } from "@/lib/betting";
import { BOT_TOPICS } from "@/lib/support-bot";
import { askSupportAI } from "@/lib/support-ai.functions";
import { useServerFn } from "@tanstack/react-start";
import { cn } from "@/lib/utils";

export type SupportMessage = { id: string; sender: string; body: string; created_at: string };

export function MessageBubble({ m, mine }: { m: SupportMessage; mine: boolean }) {
  if (m.sender === "system") {
    return <p className="py-1 text-center text-[11px] text-muted-foreground">{m.body}</p>;
  }
  return (
    <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[80%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm",
          mine ? "bg-primary text-primary-foreground" : "bg-surface text-foreground",
        )}
      >
        {!mine && (
          <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            {m.sender === "bot" ? "AI assistant" : m.sender === "agent" ? "Support agent" : "Player"}
          </span>
        )}
        {m.body}
      </div>
    </div>
  );
}

export function SupportChat() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const askAI = useServerFn(askSupportAI);
  const [thinking, setThinking] = useState(false);

  const thread = useQuery({
    queryKey: ["support-thread", user?.id],
    enabled: open && !!user,
    queryFn: async () => {
      const { data: id, error } = await supabase.rpc("support_open_thread");
      if (error) throw error;
      const { data, error: e2 } = await supabase.from("support_threads").select("id, status").eq("id", id).single();
      if (e2) throw e2;
      return data;
    },
    refetchInterval: open ? 5000 : false,
  });
  const threadId = thread.data?.id;

  const messages = useQuery({
    queryKey: ["support-messages", threadId],
    enabled: !!threadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_messages")
        .select("id, sender, body, created_at")
        .eq("thread_id", threadId!)
        .order("created_at");
      if (error) throw error;
      return data as SupportMessage[];
    },
    refetchInterval: open ? 4000 : false,
  });

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.data?.length, open]);

  async function refresh() {
    await qc.invalidateQueries({ queryKey: ["support-thread"] });
    await qc.invalidateQueries({ queryKey: ["support-messages"] });
  }

  async function send(body: string) {
    const msg = body.trim();
    if (!msg || !threadId || busy) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("support_send", { _thread: threadId, _body: msg, _as: "user" });
      if (error) throw error;
      setText("");
      await refresh();
      if (thread.data?.status === "bot") {
        setThinking(true);
        try {
          await askAI({ data: { threadId } });
        } finally {
          setThinking(false);
        }
        await refresh();
      }
    } catch (e) {
      toast.error(parseRpcError(e as never).message);
    } finally {
      setBusy(false);
    }
  }

  async function escalate() {
    if (!threadId) return;
    const { error } = await supabase.rpc("support_escalate", { _thread: threadId });
    if (error) return toast.error(parseRpcError(error).message);
    refresh();
  }

  async function closeChat() {
    if (!threadId) return;
    const { error } = await supabase.rpc("support_close", { _thread: threadId });
    if (error) return toast.error(parseRpcError(error).message);
    await qc.removeQueries({ queryKey: ["support-thread"] });
    setOpen(false);
    toast.success("Chat closed");
  }

  const status = thread.data?.status;

  return (
    <>
      {!open && (
        <button
          type="button"
          aria-label="Open support chat"
          onClick={() => setOpen(true)}
          className="fixed bottom-20 right-4 z-40 grid h-12 w-12 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg lg:bottom-6 lg:left-6 lg:right-auto"
        >
          <MessageCircle className="h-5 w-5" />
        </button>
      )}
      {open && (
        <div
          role="dialog"
          aria-label="Support chat"
          className="fixed inset-x-2 bottom-20 z-50 flex h-[70vh] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl sm:inset-x-auto sm:right-4 sm:w-[360px] lg:bottom-6 lg:left-6 lg:right-auto"
        >
          <div className="flex items-center gap-2 border-b border-border bg-header px-3 py-2.5">
            <Headset className="h-4 w-4 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">Pitchside Support</p>
              <p className="text-[11px] text-muted-foreground">
                {status === "agent" ? "Chatting with an agent" : status === "waiting" ? "Waiting for an agent…" : "AI assistant · instant answers"}
              </p>
            </div>
            {threadId && (
              <button type="button" onClick={closeChat} className="text-[11px] font-semibold text-muted-foreground hover:text-foreground">
                End chat
              </button>
            )}
            <button type="button" aria-label="Minimise chat" onClick={() => setOpen(false)} className="shrink-0 p-1 text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>

          {!user ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm">
              <p className="text-muted-foreground">Sign in to chat with our support team.</p>
              <Button asChild onClick={() => setOpen(false)}>
                <Link to="/auth">Sign in</Link>
              </Button>
            </div>
          ) : (
            <>
              <div className="flex-1 space-y-2 overflow-y-auto p-3">
                {thread.isLoading && <p className="text-center text-xs text-muted-foreground">Starting chat…</p>}
                {thread.error && <p className="text-center text-xs text-destructive">{parseRpcError(thread.error as never).message}</p>}
                {(messages.data ?? []).map((m) => (
                  <MessageBubble key={m.id} m={m} mine={m.sender === "user"} />
                ))}
                {thinking && <p className="text-xs text-muted-foreground">AI assistant is typing…</p>}
                {status === "bot" && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {BOT_TOPICS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        disabled={busy}
                        onClick={() => send(t.label)}
                        className="rounded-full border border-border px-2.5 py-1 text-xs hover:border-primary hover:text-primary"
                      >
                        {t.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={escalate}
                      className="rounded-full bg-primary/15 px-2.5 py-1 text-xs font-semibold text-primary"
                    >
                      Talk to a live agent
                    </button>
                  </div>
                )}
                <div ref={endRef} />
              </div>
              <form
                className="flex gap-2 border-t border-border p-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  send(text);
                }}
              >
                <Input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Type a message…"
                  aria-label="Message"
                  maxLength={2000}
                  disabled={!threadId}
                />
                <Button type="submit" size="icon" aria-label="Send" disabled={busy || !text.trim() || !threadId}>
                  <Send className="h-4 w-4" />
                </Button>
              </form>
            </>
          )}
        </div>
      )}
    </>
  );
}
