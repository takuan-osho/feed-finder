import { err, ok, Result, ResultAsync } from "neverthrow";

import { MAX_DISCOVERED_FEEDS } from "../config";
import { fetchTextWithUrl } from "../net/fetch";
import type { FeedDiscoveryError, FeedResult } from "../types";
import { validateTargetUrl } from "../validation/url";
import { tryCommonPaths } from "./commonPaths";
import { findMetaFeeds } from "./html";

async function runParallelDiscovery(
  targetUrl: string,
): Promise<Result<FeedResult[], FeedDiscoveryError>> {
  const [htmlResult, commonResult] = await Promise.all([
    fetchTextWithUrl(targetUrl),
    tryCommonPaths(targetUrl),
  ]);

  if (htmlResult.isOk()) {
    const { text, finalUrl } = htmlResult.value;
    const metaFeeds = text === null ? [] : findMetaFeeds(text, finalUrl);
    const commonFeeds = commonResult.isOk() ? commonResult.value : [];

    const feeds: FeedResult[] = [];
    const foundUrls = new Set<string>();

    for (const feed of metaFeeds) {
      if (!foundUrls.has(feed.url)) {
        foundUrls.add(feed.url);
        feeds.push(feed);
        if (feeds.length >= MAX_DISCOVERED_FEEDS) {
          return ok(feeds);
        }
      }
    }

    for (const feed of commonFeeds) {
      if (!foundUrls.has(feed.url)) {
        foundUrls.add(feed.url);
        feeds.push(feed);
        if (feeds.length >= MAX_DISCOVERED_FEEDS) {
          return ok(feeds);
        }
      }
    }

    return ok(feeds);
  }

  // HTML fetch failed: return common-path feeds if any were found, otherwise propagate error.
  if (commonResult.isOk() && commonResult.value.length > 0) {
    return ok(commonResult.value.slice(0, MAX_DISCOVERED_FEEDS));
  }

  return err(commonResult.isErr() ? commonResult.error : htmlResult.error);
}

/**
 * Discover feeds from a target URL using multiple strategies
 */
export function discoverFeeds(
  targetUrl: string,
): ResultAsync<FeedResult[], FeedDiscoveryError> {
  return validateTargetUrl(targetUrl)
    .mapErr((validationError): FeedDiscoveryError => ({
      type: "FETCH_FAILED",
      message: validationError.message,
    }))
    .asyncAndThen(
      (validatedUrl) =>
        new ResultAsync(runParallelDiscovery(validatedUrl.href)),
    );
}
