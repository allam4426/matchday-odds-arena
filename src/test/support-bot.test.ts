import { describe, expect, it } from "vitest";
import { BOT_FALLBACK, botReply } from "@/lib/support-bot";

describe("support bot", () => {
  it("states the 50 MVR minimum stake and 25,000 MVR max payout", () => {
    const r = botReply("what is the minimum stake?");
    expect(r).toContain("50 MVR");
    expect(r).toContain("25,000 MVR");
  });
  it("states the withdrawal cap and 2 per 24 hours", () => {
    const r = botReply("how do I withdraw");
    expect(r).toContain("25,000 MVR");
    expect(r).toContain("2 withdrawals in 24 hours");
  });
  it("falls back to a live agent for unknown questions", () => {
    expect(botReply("tell me a joke")).toBe(BOT_FALLBACK);
  });
});
