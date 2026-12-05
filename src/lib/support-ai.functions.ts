import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Player sends a message while the AI agent is handling the chat; the AI reply is saved to the thread. */
export const askSupportAI = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ threadId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { aiSupportReply } = await import("@/lib/support-ai.server");
    const db = context.supabase;
    const { data: thread } = await db.from("support_threads").select("id, status, user_id").eq("id", data.threadId).single();
    if (!thread || thread.user_id !== context.userId || thread.status !== "bot") return { escalated: false };
    const { data: msgs } = await db
      .from("support_messages")
      .select("sender, body")
      .eq("thread_id", data.threadId)
      .order("created_at", { ascending: false })
      .limit(12);
    const { reply, escalate } = await aiSupportReply((msgs ?? []).reverse());
    await db.rpc("support_send", { _thread: data.threadId, _body: reply, _as: "bot" });
    if (escalate) await db.rpc("support_escalate", { _thread: data.threadId });
    return { escalated: escalate };
  });
