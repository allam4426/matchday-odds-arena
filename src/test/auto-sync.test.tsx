import { act, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AutoSync } from "@/components/layout/AutoSync";
import { requestAutoSync } from "@/lib/auto-sync.functions";

vi.mock("@/lib/auto-sync.functions", () => ({ requestAutoSync: vi.fn() }));

const sync = vi.mocked(requestAutoSync);

describe("automatic sports sync", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sync.mockResolvedValue({ ran: false });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("requests an update on page open and then every 60 seconds", async () => {
    const queryClient = new QueryClient();
    await act(async () => {
      render(
        <QueryClientProvider client={queryClient}>
          <AutoSync />
        </QueryClientProvider>,
        undefined,
      );
    });
    expect(sync).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(59_000);
    });
    expect(sync).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(sync).toHaveBeenCalledTimes(2);
  });
});
