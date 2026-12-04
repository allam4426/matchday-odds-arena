/** Instant FAQ answers for the support assistant. Pure so it can be tested. */
export type BotTopic = { id: string; label: string; keywords: string[]; answer: string };

export const BOT_TOPICS: BotTopic[] = [
  {
    id: "deposit",
    label: "How do I deposit?",
    keywords: ["deposit", "top up", "topup", "add money", "slip", "transfer", "bml", "mib", "usdt", "crypto"],
    answer:
      "Go to Wallet → Deposit. Choose bank transfer (BML or MIB), send the money, then upload your transfer slip. Finance staff check it and credit your wallet. Crypto deposits appear there when available.",
  },
  {
    id: "withdraw",
    label: "How do withdrawals work?",
    keywords: ["withdraw", "cash out", "cashout", "payout", "pay out", "get my money"],
    answer:
      "Go to Wallet → Withdraw and enter your bank details. You can withdraw up to 25,000 MVR per request and make 2 withdrawals in 24 hours. Finance staff review each request before paying.",
  },
  {
    id: "limits",
    label: "Minimum bet and maximum win",
    keywords: ["minimum", "min", "maximum", "max", "limit", "stake"],
    answer: "The minimum stake is 50 MVR. The maximum payout on a single ticket is 25,000 MVR.",
  },
  {
    id: "settle",
    label: "When is my bet settled?",
    keywords: ["settle", "settled", "result", "won", "lost", "pending", "open bet", "combo", "accumulator"],
    answer:
      "Bets settle automatically a few minutes after the match ends. A combo ticket settles only when every match on it has finished. Check My Bets for each leg's status.",
  },
  {
    id: "account",
    label: "Account approval or login",
    keywords: ["approve", "approval", "login", "log in", "password", "account", "register", "verify"],
    answer:
      "New accounts are approved by our team before you can bet. If you forgot your password, use 'Forgot password' on the sign-in page.",
  },
];

export const BOT_FALLBACK =
  "I'm not sure about that one. Tap \"Talk to a live agent\" and a member of our team will reply here.";

export function botReply(text: string): string {
  const t = text.toLowerCase();
  let best: BotTopic | null = null;
  let bestScore = 0;
  for (const topic of BOT_TOPICS) {
    const score = topic.keywords.filter((k) => t.includes(k)).length;
    if (score > bestScore) {
      best = topic;
      bestScore = score;
    }
  }
  return best ? best.answer : BOT_FALLBACK;
}
