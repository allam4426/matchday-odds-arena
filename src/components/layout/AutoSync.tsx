import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { requestAutoSync } from "@/lib/auto-sync.functions";
import { AUTO_SYNC_INTERVAL_MS } from "@/lib/auto-sync";

/** Keeps scores and settlement moving whenever a page is open, without admin action. */
export function AutoSync() {
  const queryClient = useQueryClient();
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;

    const refresh = async () => {
      if (!active || inFlight.current || document.visibilityState === "hidden") return;
      inFlight.current = true;
      try {
        const result = await requestAutoSync();
        if (!active || !result.ran) return;
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["matches"] }),
          queryClient.invalidateQueries({ queryKey: ["match"] }),
          queryClient.invalidateQueries({ queryKey: ["odds"] }),
          queryClient.invalidateQueries({ queryKey: ["bets"] }),
          queryClient.invalidateQueries({ queryKey: ["wallet"] }),
          queryClient.invalidateQueries({ queryKey: ["notifications"] }),
        ]);
      } finally {
        inFlight.current = false;
      }
    };

    void refresh();
    const timer = window.setInterval(() => void refresh(), AUTO_SYNC_INTERVAL_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [queryClient]);

  return null;
}
