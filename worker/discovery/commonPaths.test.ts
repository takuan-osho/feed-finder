import { err, ok, ResultAsync } from "neverthrow";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { tryCommonPaths } from "./commonPaths";

// Mock dependencies
vi.mock("../validation/url", () => ({
  validateTargetUrl: vi.fn(),
}));

vi.mock("../net/fetch", () => ({
  safeFetchWithUrl: vi.fn(),
}));

import { safeFetchWithUrl } from "../net/fetch";
import { validateTargetUrl } from "../validation/url";

const mockValidateTargetUrl = vi.mocked(validateTargetUrl);
const mockSafeFetch = vi.mocked(safeFetchWithUrl);

const okFetchResult = (response: Response, finalUrl = "https://example.com") =>
  ResultAsync.fromSafePromise(Promise.resolve({ response, finalUrl }));

describe("discovery/commonPaths", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe("tryCommonPaths", () => {
    const baseUrl = "https://example.com";

    it("should discover feeds from common paths", async () => {
      const validUrl = new URL("https://example.com/feed");

      // Mock validation success for first path
      mockValidateTargetUrl
        .mockReturnValueOnce(ok(validUrl))
        .mockReturnValue(
          err({ type: "INVALID_URL_FORMAT", message: "Invalid" }),
        );

      // Mock successful HEAD request with RSS content type
      const mockResponse = new Response(null, {
        status: 200,
        headers: {
          "content-type": "application/rss+xml",
        },
      });
      mockSafeFetch.mockReturnValue(
        okFetchResult(mockResponse, "https://example.com/feed"),
      );

      const result = await tryCommonPaths(baseUrl);

      expect(result.isOk()).toBe(true);
      if (result.isOk()) {
        expect(result.value).toHaveLength(1);
        expect(result.value[0]).toEqual({
          url: "https://example.com/feed",
          title: "/feed feed",
          type: "RSS",
          discoveryMethod: "common-path",
        });
      }

      expect(mockSafeFetch).toHaveBeenCalledWith("https://example.com/feed", {
        method: "HEAD",
      });
    });

    it("should detect Atom feeds from content-type", async () => {
      const validUrl = new URL("https://example.com/atom.xml");
      mockValidateTargetUrl
        .mockReturnValueOnce(ok(validUrl))
        .mockReturnValue(
          err({ type: "INVALID_URL_FORMAT", message: "Invalid" }),
        );

      const mockResponse = new Response(null, {
        status: 200,
        headers: {
          "content-type": "application/atom+xml",
        },
      });
      mockSafeFetch.mockReturnValue(
        okFetchResult(mockResponse, "https://example.com/atom.xml"),
      );

      const result = await tryCommonPaths(baseUrl);

      expect(result.isOk()).toBe(true);
      if (result.isOk()) {
        expect(result.value[0].type).toBe("Atom");
      }
    });

    it("should try all common paths", async () => {
      const commonPaths = [
        "/feed",
        "/feeds",
        "/rss",
        "/rss.xml",
        "/feed.xml",
        "/atom.xml",
        "/index.xml",
      ];

      mockValidateTargetUrl.mockReturnValue(
        err({ type: "INVALID_URL_FORMAT", message: "Invalid" }),
      );
      // Mock validation success for all paths
      commonPaths.forEach((path) => {
        const validUrl = new URL(`https://example.com${path}`);
        mockValidateTargetUrl.mockReturnValueOnce(ok(validUrl));
      });

      // Mock all HEAD requests to return valid RSS feeds
      mockSafeFetch.mockImplementation((url: string) =>
        okFetchResult(
          new Response(null, {
            status: 200,
            headers: {
              "content-type": "application/rss+xml",
            },
          }),
          url,
        ),
      );

      const result = await tryCommonPaths(baseUrl);

      expect(result.isOk()).toBe(true);
      if (result.isOk()) {
        expect(result.value).toHaveLength(commonPaths.length);
      }

      // Verify all paths were tested
      commonPaths.forEach((path) => {
        expect(mockSafeFetch).toHaveBeenCalledWith(
          `https://example.com${path}`,
          { method: "HEAD" },
        );
      });
    });

    it("should filter out non-feed content types", async () => {
      const validUrl = new URL("https://example.com/feed");
      mockValidateTargetUrl
        .mockReturnValueOnce(ok(validUrl))
        .mockReturnValue(
          err({ type: "INVALID_URL_FORMAT", message: "Invalid" }),
        );

      // Mock response with HTML content type (not a feed)
      const mockResponse = new Response(null, {
        status: 200,
        headers: {
          "content-type": "text/html",
        },
      });
      mockSafeFetch.mockReturnValue(
        okFetchResult(mockResponse, "https://example.com/feed"),
      );

      const result = await tryCommonPaths(baseUrl);

      expect(result.isOk()).toBe(true);
      if (result.isOk()) {
        expect(result.value).toHaveLength(0); // No feeds found
      }
    });

    it("should handle fetch failures gracefully", async () => {
      const validUrl = new URL("https://example.com/feed");
      mockValidateTargetUrl
        .mockReturnValueOnce(ok(validUrl))
        .mockReturnValue(
          err({ type: "INVALID_URL_FORMAT", message: "Invalid" }),
        );

      // Mock fetch failure
      const fetchError = {
        type: "NETWORK_ERROR" as const,
        message: "Connection failed",
      };
      mockSafeFetch.mockReturnValue(
        ResultAsync.fromPromise(Promise.reject(fetchError), () => fetchError),
      );

      const result = await tryCommonPaths(baseUrl);

      expect(result.isOk()).toBe(true);
      if (result.isOk()) {
        expect(result.value).toHaveLength(0); // No feeds found due to fetch failure
      }
    });

    it("should handle invalid URLs gracefully", async () => {
      // Mock all URL validation to fail
      mockValidateTargetUrl.mockReturnValue(
        err({
          type: "INVALID_URL_FORMAT",
          message: "Invalid URL format",
        }),
      );

      const result = await tryCommonPaths(baseUrl);

      expect(result.isOk()).toBe(true);
      if (result.isOk()) {
        expect(result.value).toHaveLength(0); // No feeds found due to invalid URLs
      }

      expect(mockSafeFetch).not.toHaveBeenCalled(); // Should not fetch invalid URLs
    });

    it("should handle missing content-type header", async () => {
      const validUrl = new URL("https://example.com/feed");
      mockValidateTargetUrl
        .mockReturnValueOnce(ok(validUrl))
        .mockReturnValue(
          err({ type: "INVALID_URL_FORMAT", message: "Invalid" }),
        );

      // Mock response without content-type header
      const mockResponse = new Response(null, {
        status: 200,
        headers: {},
      });
      mockSafeFetch.mockReturnValue(
        okFetchResult(mockResponse, "https://example.com/feed"),
      );

      const result = await tryCommonPaths(baseUrl);

      expect(result.isOk()).toBe(true);
      if (result.isOk()) {
        expect(result.value).toHaveLength(0); // No feeds found without content-type
      }
    });

    it("should handle XML content types correctly", async () => {
      const validUrl = new URL("https://example.com/feed.xml");
      mockValidateTargetUrl
        .mockReturnValueOnce(ok(validUrl))
        .mockReturnValue(
          err({ type: "INVALID_URL_FORMAT", message: "Invalid" }),
        );

      // Mock response with generic XML content type
      const mockResponse = new Response(null, {
        status: 200,
        headers: {
          "content-type": "text/xml; charset=utf-8",
        },
      });
      mockSafeFetch.mockReturnValue(
        okFetchResult(mockResponse, "https://example.com/feed.xml"),
      );

      const result = await tryCommonPaths(baseUrl);

      expect(result.isOk()).toBe(true);
      if (result.isOk()) {
        expect(result.value).toHaveLength(1);
        expect(result.value[0].type).toBe("RSS"); // Default to RSS for XML
      }
    });

    it("should create appropriate feed titles based on paths", async () => {
      // Test with all common paths from the implementation
      const commonPaths = [
        "/feed",
        "/feeds",
        "/rss",
        "/rss.xml",
        "/feed.xml",
        "/atom.xml",
        "/index.xml",
      ];

      mockValidateTargetUrl.mockReturnValue(
        err({ type: "INVALID_URL_FORMAT", message: "Invalid" }),
      );
      commonPaths.forEach((path) => {
        const validUrl = new URL(`https://example.com${path}`);
        mockValidateTargetUrl.mockReturnValueOnce(ok(validUrl));
      });

      mockSafeFetch.mockImplementation((url: string) =>
        okFetchResult(
          new Response(null, {
            status: 200,
            headers: {
              "content-type": "application/rss+xml",
            },
          }),
          url,
        ),
      );

      const result = await tryCommonPaths("https://example.com");

      expect(result.isOk()).toBe(true);
      if (result.isOk()) {
        expect(result.value).toHaveLength(commonPaths.length);
        // Results might be in different order due to Promise.all
        const titles = result.value.map((feed) => feed.title).sort();
        const expectedTitles = commonPaths.map((path) => `${path} feed`).sort();
        expect(titles).toEqual(expectedTitles);
      }
    });

    // Issue #35: Should discover relative feeds from subpaths like /ja/blog/
    it("should discover relative feeds from subpaths (Issue #35)", async () => {
      const blogUrl = "https://backlog.com/ja/blog/";

      // Mock validation for both base URL and the expected feed URL
      mockValidateTargetUrl.mockImplementation((url: string) => {
        if (url === blogUrl || url === "https://backlog.com/ja/blog/feed/") {
          return ok(new URL(url));
        }
        return err({ type: "INVALID_URL_FORMAT", message: "Invalid" });
      });

      // Mock response for the expected relative feed path
      const feedUrl = "https://backlog.com/ja/blog/feed/";
      const mockFeedResponse = new Response(null, {
        status: 200,
        headers: {
          "content-type": "application/rss+xml",
        },
      });

      // Set up safeFetch mock to succeed for the feed path
      mockSafeFetch.mockImplementation((url: string) => {
        if (url === feedUrl) {
          return okFetchResult(mockFeedResponse, feedUrl);
        }
        // All other paths should fail
        const error = { type: "FETCH_FAILED", message: "Not found" } as const;
        return ResultAsync.fromPromise(Promise.reject(error), () => error);
      });

      const result = await tryCommonPaths(blogUrl);

      expect(result.isOk()).toBe(true);
      if (result.isOk()) {
        const feeds = result.value;
        expect(feeds).toHaveLength(1);
        expect(feeds[0].url).toBe(feedUrl);
        expect(feeds[0].type).toBe("RSS");
        expect(feeds[0].title).toBe("feed/ feed");
      }
    });

    it("should deduplicate identical root and relative URLs before fetching", async () => {
      mockValidateTargetUrl.mockImplementation((url: string) =>
        ok(new URL(url)),
      );
      mockSafeFetch.mockImplementation((url: string) =>
        okFetchResult(
          new Response(null, {
            status: 200,
            headers: { "content-type": "application/rss+xml" },
          }),
          url,
        ),
      );

      const result = await tryCommonPaths("https://example.com/");

      expect(result.isOk()).toBe(true);
      // 7 root paths + 7 relative paths with 4 overlapping (.xml) = 10 unique URLs
      expect(mockSafeFetch).toHaveBeenCalledTimes(10);
      if (result.isOk()) {
        expect(result.value).toHaveLength(10);
      }
    });

    it("should detect uppercase Application/Atom+XML as Atom and reject non-feed XML subtypes", async () => {
      mockValidateTargetUrl
        .mockReturnValueOnce(ok(new URL("https://example.com/atom.xml")))
        .mockReturnValueOnce(ok(new URL("https://example.com/other.xml")))
        .mockReturnValue(
          err({ type: "INVALID_URL_FORMAT", message: "Invalid" }),
        );

      mockSafeFetch
        .mockReturnValueOnce(
          okFetchResult(
            new Response(null, {
              status: 200,
              headers: {
                "content-type": "Application/Atom+XML; charset=utf-8",
              },
            }),
            "https://cdn.example.com/atom.xml",
          ),
        )
        .mockReturnValueOnce(
          okFetchResult(
            new Response(null, {
              status: 200,
              headers: { "content-type": "text/xml-external-parsed-entity" },
            }),
            "https://example.com/other.xml",
          ),
        );

      const result = await tryCommonPaths("https://example.com");

      expect(result.isOk()).toBe(true);
      if (result.isOk()) {
        expect(result.value).toHaveLength(1);
        expect(result.value[0].url).toBe("https://cdn.example.com/atom.xml");
        expect(result.value[0].type).toBe("Atom");
      }
    });
  });
});
