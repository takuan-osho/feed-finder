import { ok, Result, ResultAsync } from "neverthrow";

import { MAX_DISCOVERED_FEEDS, SUPPORTED_FEED_TYPES } from "../config";
import { safeFetchWithUrl } from "../net/fetch";
import type { FeedDiscoveryError, FeedResult } from "../types";
import { validateTargetUrl } from "../validation/url";
import { extractFeedTypeTitle } from "./html";

/**
 * Try to discover feeds from common feed paths
 */
export function tryCommonPaths(
  baseUrl: string,
): ResultAsync<FeedResult[], FeedDiscoveryError> {
  // Root level paths (absolute from domain root)
  const rootPaths = [
    "/feed",
    "/feeds",
    "/rss",
    "/rss.xml",
    "/feed.xml",
    "/atom.xml",
    "/index.xml",
  ];

  // Relative paths from current URL path (Issue #35)
  const relativePaths = [
    "feed/",
    "feeds/",
    "rss/",
    "feed.xml",
    "rss.xml",
    "atom.xml",
    "index.xml",
  ];

  const commonPaths = [...rootPaths, ...relativePaths];

  // Create all feed URLs first, deduplicate, and filter valid ones
  const seenUrls = new Set<string>();
  const validFeedUrls = commonPaths
    .map((path) => {
      const urlResult = Result.fromThrowable(
        () => new URL(path, baseUrl).href,
        () => null,
      )();

      if (urlResult.isErr()) return null;

      const feedUrl = urlResult.value;
      const validation = validateTargetUrl(feedUrl);
      if (validation.isErr()) return null;

      const normalizedHref = validation.value.href;
      if (seenUrls.has(normalizedHref)) return null;
      seenUrls.add(normalizedHref);

      return { path, url: normalizedHref };
    })
    .filter((item): item is { path: string; url: string } => item !== null);

  // Process all valid URLs in parallel using HEAD requests
  const feedPromises = validFeedUrls.map(({ path, url }) =>
    safeFetchWithUrl(url, { method: "HEAD" })
      .map(({ response, finalUrl }) => {
        response.body?.cancel().catch(() => {});
        const rawContentType = response.headers.get("content-type") || "";
        const mediaType =
          rawContentType.split(";")[0]?.trim().toLowerCase() ?? "";

        if (SUPPORTED_FEED_TYPES.includes(mediaType)) {
          return {
            url: finalUrl,
            title: `${path} feed`,
            type: extractFeedTypeTitle(mediaType),
            discoveryMethod: "common-path",
          } as FeedResult;
        }
        return null;
      })
      .orElse(() => ok(null)),
  );

  return ResultAsync.combine(feedPromises).map((results) => {
    const feeds: FeedResult[] = [];
    const foundFinalUrls = new Set<string>();

    for (const feed of results) {
      if (feed && !foundFinalUrls.has(feed.url)) {
        foundFinalUrls.add(feed.url);
        feeds.push(feed);
        if (feeds.length >= MAX_DISCOVERED_FEEDS) {
          break;
        }
      }
    }

    return feeds;
  });
}
