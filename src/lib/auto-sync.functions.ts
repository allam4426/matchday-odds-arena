import { createServerFn } from "@tanstack/react-start";

import { runAutoSync } from "./auto-sync.server";

/** Public, throttled trigger: refreshes scores and settles finished matches at most once a minute. Returns no private data. */
export const requestAutoSync = createServerFn({ method: "POST" }).handler(async () => {
  try {
    return await runAutoSync();
  } catch (e) {
    console.error("auto sync failed", e);
    return { ran: false, error: "Sync unavailable" };
  }
});
