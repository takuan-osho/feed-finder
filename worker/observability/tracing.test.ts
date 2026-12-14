import { describe, expect, it, vi } from "vitest";

import { withSpan } from "./tracing";

describe("observability/tracing", () => {
  it("runs fn without a span when ctx has no tracing", async () => {
    const result = await withSpan(undefined, "op", {}, async (span) => {
      expect(span).toBeUndefined();
      return 42;
    });
    expect(result).toBe(42);
  });

  it("creates a span with attributes when tracing is available", async () => {
    const setAttribute = vi.fn();
    const enterSpan = vi.fn(
      async (_name: string, cb: (span: unknown) => Promise<unknown>) =>
        cb({ setAttribute, isTraced: true }),
    );
    const result = await withSpan(
      { tracing: { enterSpan } },
      "feed_discovery",
      { "http.route": "/api/search-feeds" },
      async () => "ok",
    );
    expect(result).toBe("ok");
    expect(enterSpan).toHaveBeenCalledWith(
      "feed_discovery",
      expect.any(Function),
    );
    expect(setAttribute).toHaveBeenCalledWith(
      "http.route",
      "/api/search-feeds",
    );
  });

  it("falls back to running fn when enterSpan throws before starting", async () => {
    const enterSpan = vi.fn(async () => {
      throw new Error("tracing unavailable");
    });
    const result = await withSpan(
      { tracing: { enterSpan } },
      "op",
      {},
      async () => "fallback",
    );
    expect(result).toBe("fallback");
  });

  it("propagates errors thrown by fn inside the span", async () => {
    const enterSpan = vi.fn(
      async (_name: string, cb: (span: unknown) => Promise<unknown>) =>
        cb({ setAttribute: vi.fn() }),
    );
    await expect(
      withSpan({ tracing: { enterSpan } }, "op", {}, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
  });
});
