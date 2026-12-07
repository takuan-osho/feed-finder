import { discoverFeeds } from "./discovery";
import { addSecurityHeaders, handleCorsPreflightRequest } from "./http/cors";
import {
  createErrorResponse,
  createUnhandledExceptionResponse,
} from "./http/errors";
import {
  createRateLimitedResponse,
  isRateLimited,
  type RateLimitEnv,
} from "./http/rateLimit";
import { logAccess } from "./observability/logger";
import {
  checkContentLength,
  checkJsonContentType,
  checkUrlLength,
  normalizeUrl,
  parseRequestBody,
  readJsonBody,
} from "./validation/request";
import { validateTargetUrl } from "./validation/url";

/**
 * Handle feed search requests
 */
async function handleFeedSearch(
  request: Request,
  requestId?: string,
): Promise<Response> {
  const result = await checkJsonContentType(request.headers)
    .andThen(checkContentLength)
    .asyncAndThen(() => readJsonBody(request))
    .andThen(parseRequestBody)
    .andThen(checkUrlLength)
    .andThen(normalizeUrl)
    .andThen(validateTargetUrl)
    .andThen((validatedUrl) =>
      discoverFeeds(validatedUrl.href).map((feeds) => ({
        success: true,
        searchedUrl: validatedUrl.href,
        totalFound: feeds.length,
        feeds,
      })),
    );

  return result.match(
    (successData) => Response.json(successData),
    (error) => createErrorResponse(error, requestId),
  );
}

async function dispatch(
  request: Request,
  url: URL,
  env: RateLimitEnv,
  requestId: string | undefined,
): Promise<Response> {
  if (request.method === "OPTIONS") {
    return handleCorsPreflightRequest(request);
  }

  if (url.pathname.startsWith("/api/")) {
    if (url.pathname === "/api/search-feeds" && request.method === "POST") {
      if (await isRateLimited(request, env, requestId)) {
        return addSecurityHeaders(
          createRateLimitedResponse(requestId),
          request,
        );
      }
      const response = await handleFeedSearch(request, requestId);
      return addSecurityHeaders(response, request);
    }
    return addSecurityHeaders(
      new Response("Not Found", { status: 404 }),
      request,
    );
  }

  return addSecurityHeaders(new Response(null, { status: 404 }), request);
}

const MAX_LOG_ROUTE_LENGTH = 200;

/**
 * Main Worker entry point
 */
export default {
  async fetch(request: Request, env: RateLimitEnv = {}): Promise<Response> {
    const start = Date.now();
    const requestId = request.headers.get("cf-ray") ?? undefined;
    let route = "/invalid";

    let response: Response;
    try {
      const url = new URL(request.url);
      route = url.pathname.slice(0, MAX_LOG_ROUTE_LENGTH);
      response = await dispatch(request, url, env, requestId);
    } catch (error) {
      response = addSecurityHeaders(
        createUnhandledExceptionResponse(error, requestId),
        request,
      );
    }

    logAccess({
      method: request.method,
      route,
      status_code: response.status,
      duration_ms: Date.now() - start,
      request_id: requestId,
    });

    return response;
  },
} satisfies ExportedHandler<Env>;
