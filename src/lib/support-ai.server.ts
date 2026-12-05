import { GatewayError, streamResponse } from "@lovable.dev/ai-gateway";
import { BOT_FALLBACK, BOT_TOPICS } from "@/lib/support-bot";

export const ESCALATE_TOKEN = "[ESCALATE]";

const INSTRUCTIONS = `You are the Pitchside sportsbook support assistant (currency MVR). Be brief, friendly and plain (max ~90 words).
Facts you may rely on:
${BOT_TOPICS.map((t) => `- ${t.answer}`).join("\n")}
- Crypto (USDT) deposits are available in Wallet → Deposit when the house has enabled a wallet.
Rules: never invent balances, bet results or promises; you cannot see the player's account. Never ask for passwords.
If the player asks for a human, is upset, reports missing money, a disputed bet, or anything you cannot answer from the facts, reply with a short handover sentence and end your reply with ${ESCALATE_TOKEN}.
Encourage responsible gambling if the player seems distressed.`;

export type ChatTurn = { sender: string; body: string };

/** Ask the AI for a reply. Returns the reply text and whether to hand over to a human. */
export async function aiSupportReply(history: ChatTurn[]): Promise<{ reply: string; escalate: boolean }> {
  const input = history
    .filter((m) => m.sender === "user" || m.sender === "bot")
    .slice(-12)
    .map((m) => ({ role: m.sender === "user" ? ("user" as const) : ("assistant" as const), content: m.body }));
  let text = "";
  try {
    const stream = await streamResponse({ model: "openai/gpt-6-astra", instructions: INSTRUCTIONS, input });
    for await (const ev of stream) {
      if (ev.type === "response.output_text.delta") text += ev.delta;
    }
  } catch (e) {
    console.error("support AI failed", e instanceof GatewayError ? e.code : e);
    return { reply: BOT_FALLBACK, escalate: false };
  }
  return parseAiReply(text);
}

export function parseAiReply(raw: string): { reply: string; escalate: boolean } {
  const escalate = raw.includes(ESCALATE_TOKEN);
  const reply = raw.split(ESCALATE_TOKEN).join("").trim().slice(0, 2000);
  return { reply: reply || BOT_FALLBACK, escalate };
}
