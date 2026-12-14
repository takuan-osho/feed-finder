// OpenTelemetry-first custom spans via the Workers tracing API.
// Export is OTLP through the account-level destination configured in
// cloudflare.config.ts, so the backend can be swapped by changing the
// destination slug there; no code change is needed to leave Grafana.
//
// Span/attribute names follow OTel semantic conventions where they exist
// (http.route, http.request.method, http.response.status_code).
// Keep span names low-cardinality: never embed URLs, ids, or user input.

export interface SpanLike {
  setAttribute(key: string, value: string | number | boolean): void;
  readonly isTraced?: boolean;
}

interface TracingLike {
  enterSpan<T>(
    name: string,
    callback: (span: SpanLike) => Promise<T> | T,
  ): Promise<T>;
}

// ctx.tracing is provided by the Workers runtime when traces are enabled.
// It is not in @cloudflare/workers-types yet, hence the structural type.
export const tracingFrom = (ctx: unknown): TracingLike | undefined => {
  const tracing = (ctx as { tracing?: TracingLike } | undefined)?.tracing;
  return tracing && typeof tracing.enterSpan === "function"
    ? tracing
    : undefined;
};

/**
 * Run `fn` inside a custom span when tracing is available; otherwise run
 * it directly. Tracing must never break request handling, so a tracing
 * failure falls back to running `fn` without a span. Note: if `fn` itself
 * throws after partially running inside the span, it is not retried.
 */
export const withSpan = async <T>(
  ctx: unknown,
  name: string,
  attributes: Record<string, string | number | boolean>,
  fn: (span: SpanLike | undefined) => Promise<T>,
): Promise<T> => {
  const tracing = tracingFrom(ctx);
  if (!tracing) {
    return fn(undefined);
  }
  let started = false;
  try {
    return await tracing.enterSpan(name, async (span) => {
      started = true;
      for (const [key, value] of Object.entries(attributes)) {
        span.setAttribute(key, value);
      }
      return fn(span);
    });
  } catch (error) {
    if (started) {
      throw error;
    }
    return fn(undefined);
  }
};
