import { describe, expect, it, vi } from "vitest";
vi.mock("@lovable.dev/ai-gateway", () => ({ streamResponse: vi.fn(), GatewayError: class {} }));
import { parseAiReply } from "@/lib/support-ai.server";
import { BOT_FALLBACK } from "@/lib/support-bot";

describe("AI support reply", () => {
  it("hands over to a live agent when the AI asks to", () => {
    expect(parseAiReply("Let me connect you to our team. [ESCALATE]")).toEqual({ reply: "Let me connect you to our team.", escalate: true });
  });
  it("keeps the AI in charge otherwise", () => {
    expect(parseAiReply("Minimum stake is 50 MVR.").escalate).toBe(false);
  });
  it("falls back when the AI says nothing", () => {
    expect(parseAiReply("  ").reply).toBe(BOT_FALLBACK);
  });
});
