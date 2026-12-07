import { describe, expect, it, vi } from "vitest";

import {
  extractAttributeValue,
  extractFeedTypeTitle,
  findMetaFeeds,
  findMetaFeedsWithStringParsing,
} from "./html";

describe("discovery/html", () => {
  describe("extractFeedTypeTitle", () => {
    it("should return RSS for RSS types", () => {
      expect(extractFeedTypeTitle("application/rss+xml")).toBe("RSS");
      expect(extractFeedTypeTitle("application/rdf+xml")).toBe("RSS");
      expect(extractFeedTypeTitle("text/xml")).toBe("RSS");
      expect(extractFeedTypeTitle("application/xml")).toBe("RSS");
    });

    it("should return Atom for Atom types", () => {
      expect(extractFeedTypeTitle("application/atom+xml")).toBe("Atom");
    });

    it("should be case insensitive", () => {
      expect(extractFeedTypeTitle("APPLICATION/RSS+XML")).toBe("RSS");
      expect(extractFeedTypeTitle("Application/Atom+XML")).toBe("Atom");
    });

    it("should default to RSS for unknown types", () => {
      expect(extractFeedTypeTitle("unknown/type")).toBe("RSS");
      expect(extractFeedTypeTitle("")).toBe("RSS");
    });
  });

  describe("extractAttributeValue", () => {
    it("should extract attribute values with double quotes", () => {
      const tag = '<link href="https://example.com/feed.xml" rel="alternate">';
      expect(extractAttributeValue(tag, "href")).toBe(
        "https://example.com/feed.xml",
      );
      expect(extractAttributeValue(tag, "rel")).toBe("alternate");
    });

    it("should extract attribute values with single quotes", () => {
      const tag = "<link href='https://example.com/feed.xml' rel='alternate'>";
      expect(extractAttributeValue(tag, "href")).toBe(
        "https://example.com/feed.xml",
      );
      expect(extractAttributeValue(tag, "rel")).toBe("alternate");
    });

    it("should handle mixed quotes", () => {
      const tag =
        "<link href=\"https://example.com/feed.xml\" rel='alternate'>";
      expect(extractAttributeValue(tag, "href")).toBe(
        "https://example.com/feed.xml",
      );
      expect(extractAttributeValue(tag, "rel")).toBe("alternate");
    });

    it("should be case insensitive for attribute names", () => {
      const tag = '<LINK HREF="https://example.com/feed.xml" REL="alternate">';
      expect(extractAttributeValue(tag, "href")).toBe(
        "https://example.com/feed.xml",
      );
      expect(extractAttributeValue(tag, "Href")).toBe(
        "https://example.com/feed.xml",
      );
      expect(extractAttributeValue(tag, "HREF")).toBe(
        "https://example.com/feed.xml",
      );
    });

    it("should handle whitespace around equals sign", () => {
      const tag =
        '<link href = "https://example.com/feed.xml" rel= "alternate">';
      expect(extractAttributeValue(tag, "href")).toBe(
        "https://example.com/feed.xml",
      );
      expect(extractAttributeValue(tag, "rel")).toBe("alternate");
    });

    it("should handle tabs as whitespace", () => {
      const tag = '<link href\t=\t"https://example.com/feed.xml">';
      expect(extractAttributeValue(tag, "href")).toBe(
        "https://example.com/feed.xml",
      );
    });

    it("should handle HTML whitespace around attribute separators", () => {
      const tag =
        '<link href\n=\r"https://example.com/feed.xml" rel\f=\n"alternate">';

      expect(extractAttributeValue(tag, "href")).toBe(
        "https://example.com/feed.xml",
      );
      expect(extractAttributeValue(tag, "rel")).toBe("alternate");
    });

    it("should return null for missing attributes", () => {
      const tag = '<link href="https://example.com/feed.xml">';
      expect(extractAttributeValue(tag, "rel")).toBe(null);
      expect(extractAttributeValue(tag, "nonexistent")).toBe(null);
    });

    it("should return null for malformed attributes", () => {
      const tag = "<link href=https://example.com/feed.xml>";
      expect(extractAttributeValue(tag, "href")).toBe(null);
    });

    it("should handle empty attribute values", () => {
      const tag = '<link href="" rel="alternate">';
      expect(extractAttributeValue(tag, "href")).toBe("");
    });

    it("should handle attributes with special characters", () => {
      const tag =
        '<link href="https://example.com/feed?param=value&amp;other=1" rel="alternate">';
      expect(extractAttributeValue(tag, "href")).toBe(
        "https://example.com/feed?param=value&amp;other=1",
      );
    });

    it("should not match attribute names inside longer attributes", () => {
      const tag =
        '<link data-href="https://example.com/not-a-feed.xml" hrefx="/wrong.xml" href="/feed.xml" rel="alternate">';

      expect(extractAttributeValue(tag, "href")).toBe("/feed.xml");
    });

    it("should ignore attribute-like text inside quoted values", () => {
      const tag =
        '<link title=" href " href="/feed.xml" rel="alternate" type="application/rss+xml">';

      expect(extractAttributeValue(tag, "href")).toBe("/feed.xml");
    });
  });

  describe("findMetaFeeds", () => {
    const baseUrl = "https://example.com";

    it("should find RSS feeds from link tags", () => {
      const html = `
        <html>
          <head>
            <link rel="alternate" type="application/rss+xml" href="/feed.xml" title="RSS Feed">
            <link rel="alternate" type="application/atom+xml" href="/atom.xml" title="Atom Feed">
          </head>
        </html>
      `;

      const result = findMetaFeeds(html, baseUrl);

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        title: "RSS Feed",
        url: "https://example.com/feed.xml",
        type: "RSS",
        discoveryMethod: "meta-tag",
      });
      expect(result[1]).toEqual({
        title: "Atom Feed",
        url: "https://example.com/atom.xml",
        type: "Atom",
        discoveryMethod: "meta-tag",
      });
    });

    it("should handle absolute URLs", () => {
      const html = `
        <html>
          <head>
            <link rel="alternate" type="application/rss+xml" href="https://other.example.com/feed.xml">
          </head>
        </html>
      `;

      const result = findMetaFeeds(html, baseUrl);

      expect(result).toHaveLength(1);
      expect(result[0].url).toBe("https://other.example.com/feed.xml");
    });

    it.each([
      ["javascript:", "javascript:alert(document.domain)"],
      ["mixed-case javascript:", "JaVaScRiPt:alert(1)"],
      ["data:", "data:text/html,<script>alert(1)</script>"],
      ["vbscript:", "vbscript:msgbox(1)"],
      ["file:", "file:///etc/passwd"],
      ["ftp:", "ftp://example.com/feed.xml"],
      ["localhost:", "http://localhost/feed.xml"],
      ["private IP:", "http://169.254.169.254/latest/meta-data/"],
      ["credentials:", "https://user:pass@example.com/feed.xml"],
    ])("should skip feed links with a %s URL", (_label, href) => {
      const html = `
        <html>
          <head>
            <link rel="alternate" type="application/rss+xml" href="${href}">
            <link rel="alternate" type="application/rss+xml" href="/feed.xml">
          </head>
        </html>
      `;

      const result = findMetaFeeds(html, baseUrl);

      expect(result).toHaveLength(1);
      expect(result[0].url).toBe("https://example.com/feed.xml");
    });

    it("should keep http and https feed links", () => {
      const html = `
        <html>
          <head>
            <link rel="alternate" type="application/rss+xml" href="http://example.com/rss.xml">
            <link rel="alternate" type="application/atom+xml" href="https://example.com/atom.xml">
          </head>
        </html>
      `;

      const result = findMetaFeeds(html, baseUrl);

      expect(result.map((feed) => feed.url)).toEqual([
        "http://example.com/rss.xml",
        "https://example.com/atom.xml",
      ]);
    });

    it("should use default title when title is missing", () => {
      const html = `
        <html>
          <head>
            <link rel="alternate" type="application/rss+xml" href="/feed.xml">
          </head>
        </html>
      `;

      const result = findMetaFeeds(html, baseUrl);

      expect(result).toHaveLength(1);
      expect(result[0].title).toBe("RSS/Atom feed");
    });

    it("should ignore non-alternate links", () => {
      const html = `
        <html>
          <head>
            <link rel="stylesheet" type="text/css" href="/style.css">
            <link rel="alternate" type="application/rss+xml" href="/feed.xml">
          </head>
        </html>
      `;

      const result = findMetaFeeds(html, baseUrl);

      expect(result).toHaveLength(1);
      expect(result[0].url).toBe("https://example.com/feed.xml");
    });

    it("should ignore unsupported MIME types", () => {
      const html = `
        <html>
          <head>
            <link rel="alternate" type="text/html" href="/index.html">
            <link rel="alternate" type="application/rss+xml" href="/feed.xml">
          </head>
        </html>
      `;

      const result = findMetaFeeds(html, baseUrl);

      expect(result).toHaveLength(1);
      expect(result[0].url).toBe("https://example.com/feed.xml");
    });

    it("should handle MIME types with charset", () => {
      const html = `
        <html>
          <head>
            <link rel="alternate" type="application/rss+xml; charset=utf-8" href="/feed.xml">
          </head>
        </html>
      `;

      const result = findMetaFeeds(html, baseUrl);

      expect(result).toHaveLength(1);
      expect(result[0].type).toBe("RSS");
    });

    it("should handle multiple rel values", () => {
      const html = `
        <html>
          <head>
            <link rel="alternate nofollow" type="application/rss+xml" href="/feed.xml">
          </head>
        </html>
      `;

      const result = findMetaFeeds(html, baseUrl);

      expect(result).toHaveLength(1);
      expect(result[0].url).toBe("https://example.com/feed.xml");
    });

    it("should skip invalid URLs", () => {
      const html = `
        <html>
          <head>
            <link rel="alternate" type="application/rss+xml" href="">
            <link rel="alternate" type="application/rss+xml" href="/valid-feed.xml">
          </head>
        </html>
      `;

      const result = findMetaFeeds(html, baseUrl);

      expect(result).toHaveLength(1);
      expect(result[0].url).toBe("https://example.com/valid-feed.xml");
    });

    it("should deduplicate identical feed URLs in findMetaFeeds", () => {
      const html = `
        <html>
          <head>
            <link rel="alternate" type="application/rss+xml" href="/feed.xml" title="First">
            <link rel="alternate" type="application/rss+xml" href="/feed.xml" title="Duplicate">
          </head>
        </html>
      `;

      const result = findMetaFeeds(html, baseUrl);

      expect(result).toHaveLength(1);
      expect(result[0].title).toBe("First");
    });

    it("should sanitize control characters and cap title length", () => {
      const longTitle = "Feed\n\tTitle\x00" + "a".repeat(250);
      const html = `
        <html>
          <head>
            <link rel="alternate" type="application/rss+xml" href="/feed.xml" title="${longTitle}">
          </head>
        </html>
      `;

      const result = findMetaFeeds(html, baseUrl);

      expect(result).toHaveLength(1);
      expect(result[0].title).toHaveLength(200);
      expect(result[0].title?.startsWith("Feed Title")).toBe(true);
    });

    it("should slice at </head> so huge body content is not parsed", () => {
      const head =
        '<html><head><link rel="alternate" type="application/rss+xml" href="/feed.xml" title="Head Feed"></head>';
      const hugeBody = `<body>${"<div>item</div>".repeat(10000)}</body></html>`;

      const result = findMetaFeeds(head + hugeBody, baseUrl);

      expect(result).toHaveLength(1);
      expect(result[0].title).toBe("Head Feed");
    });

    it("should cap discovered feeds at MAX_DISCOVERED_FEEDS", () => {
      const links = Array.from(
        { length: 60 },
        (_, i) =>
          `<link rel="alternate" type="application/rss+xml" href="/feed-${i}.xml">`,
      ).join("");
      const html = `<html><head>${links}</head></html>`;

      const result = findMetaFeeds(html, baseUrl);

      expect(result).toHaveLength(50);
    });

    it("should fallback to string parsing on HTML parse error", async () => {
      // Mock parse function to throw error
      await vi.resetModules();
      vi.doMock("node-html-parser", () => ({
        parse: vi.fn().mockImplementation(() => {
          throw new Error("Parse error");
        }),
      }));

      const html =
        '<link rel="alternate" type="application/rss+xml" href="/feed.xml">';

      try {
        const { findMetaFeeds: findMetaFeedsWithMock } = await import("./html");
        const result = findMetaFeedsWithMock(html, baseUrl);

        expect(result).toEqual([
          {
            title: "RSS/Atom feed",
            url: "https://example.com/feed.xml",
            type: "RSS",
            discoveryMethod: "meta-tag",
          },
        ]);
      } finally {
        vi.doUnmock("node-html-parser");
        await vi.resetModules();
      }
    });
  });

  describe("findMetaFeedsWithStringParsing", () => {
    const baseUrl = "https://example.com";

    it("should find feeds using string parsing as fallback", () => {
      const html =
        '<html><head><link rel="alternate" type="application/rss+xml" href="/feed.xml" title="RSS Feed"></head></html>';

      const result = findMetaFeedsWithStringParsing(html, baseUrl);

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        title: "RSS Feed",
        url: "https://example.com/feed.xml",
        type: "RSS",
        discoveryMethod: "meta-tag",
      });
    });

    it("should handle case insensitive link tags", () => {
      const html =
        '<HTML><HEAD><LINK REL="alternate" TYPE="application/rss+xml" HREF="/feed.xml"></HEAD></HTML>';

      const result = findMetaFeedsWithStringParsing(html, baseUrl);

      expect(result).toHaveLength(1);
      expect(result[0].url).toBe("https://example.com/feed.xml");
    });

    it("should deduplicate feeds", () => {
      const html = `
        <link rel="alternate" type="application/rss+xml" href="/feed.xml">
        <link rel="alternate" type="application/rss+xml" href="/feed.xml">
      `;

      const result = findMetaFeedsWithStringParsing(html, baseUrl);

      expect(result).toHaveLength(1);
    });

    it("should handle whitespace around fallback attribute separators", () => {
      const html =
        '<link rel = "alternate" type = "application/rss+xml" href = "/feed.xml">';

      const result = findMetaFeedsWithStringParsing(html, baseUrl);

      expect(result).toHaveLength(1);
      expect(result[0].url).toBe("https://example.com/feed.xml");
    });

    it("should handle multiline fallback link attributes", () => {
      const html = `<link
        rel="alternate"
        type="application/rss+xml"
        href="/feed.xml"
      >`;

      const result = findMetaFeedsWithStringParsing(html, baseUrl);

      expect(result).toHaveLength(1);
      expect(result[0].url).toBe("https://example.com/feed.xml");
    });

    it("should trim feed MIME values in fallback parsing", () => {
      const html =
        '<link rel="alternate" type=" application/rss+xml ; charset=utf-8" href="/feed.xml">';

      const result = findMetaFeedsWithStringParsing(html, baseUrl);

      expect(result).toHaveLength(1);
      expect(result[0].url).toBe("https://example.com/feed.xml");
    });

    it.each([
      ["javascript:", "javascript:alert(document.domain)"],
      ["data:", "data:text/html,payload"],
      ["file:", "file:///etc/passwd"],
    ])(
      "should skip feed links with a %s URL scheme in fallback parsing",
      (_label, href) => {
        const html = `
          <link rel="alternate" type="application/rss+xml" href="${href}">
          <link rel="alternate" type="application/rss+xml" href="/feed.xml">
        `;

        const result = findMetaFeedsWithStringParsing(html, baseUrl);

        expect(result).toHaveLength(1);
        expect(result[0].url).toBe("https://example.com/feed.xml");
      },
    );

    it("should not misinterpret <linkedin> or <link-card> as <link> tags", () => {
      const html = `
        <linkedin rel="alternate" type="application/rss+xml" href="/not-a-feed.xml">
        <link-card rel="alternate" type="application/rss+xml" href="/not-a-feed2.xml">
        <link rel="alternate" type="application/rss+xml" href="/feed.xml">
      `;

      const result = findMetaFeedsWithStringParsing(html, baseUrl);

      expect(result).toHaveLength(1);
      expect(result[0].url).toBe("https://example.com/feed.xml");
    });
  });
});
