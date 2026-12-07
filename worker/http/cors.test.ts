import { describe, expect, it } from "vitest";

import { addSecurityHeaders, handleCorsPreflightRequest } from "./cors";

describe("http/cors", () => {
  describe("addSecurityHeaders", () => {
    it("should add security headers to response", () => {
      const originalResponse = new Response("test content", { status: 200 });
      const request = new Request("https://example.com");

      const result = addSecurityHeaders(originalResponse, request);

      expect(result.status).toBe(200);
      expect(result.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(result.headers.get("X-Frame-Options")).toBeNull();
      expect(result.headers.get("Referrer-Policy")).toBe(
        "strict-origin-when-cross-origin",
      );
      const csp = result.headers.get("Content-Security-Policy") ?? "";
      expect(csp).toContain("default-src 'none'");
      expect(csp).toContain("script-src 'none'");
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("frame-ancestors 'none'");
    });

    it("should enforce HTTPS with Strict-Transport-Security", () => {
      const result = addSecurityHeaders(new Response("test"));

      const hsts = result.headers.get("Strict-Transport-Security") ?? "";
      const maxAge = Number(/max-age=(\d+)/.exec(hsts)?.[1] ?? 0);
      expect(maxAge).toBeGreaterThanOrEqual(31536000);
      expect(hsts).toContain("includeSubDomains");
    });

    it.each([
      ["an allowed origin", "http://localhost:5173"],
      ["a disallowed origin", "https://evil.example.com"],
      ["no origin", null],
    ])("should set Vary: Origin for %s", (_label, origin) => {
      const request = new Request("https://example.com", {
        headers: origin ? { Origin: origin } : {},
      });

      const result = addSecurityHeaders(new Response("test"), request);

      expect(result.headers.get("Vary")).toBe("Origin");
    });

    it("should keep existing Vary values when adding Origin", () => {
      const originalResponse = new Response("test", {
        headers: { Vary: "Accept-Encoding" },
      });

      const result = addSecurityHeaders(originalResponse);

      expect(result.headers.get("Vary")).toBe("Accept-Encoding, Origin");
    });

    it("should not duplicate Origin in Vary", () => {
      const originalResponse = new Response("test", {
        headers: { Vary: "origin" },
      });

      const result = addSecurityHeaders(originalResponse);

      expect(result.headers.get("Vary")).toBe("origin");
    });

    it("should add CORS headers for allowed origins", () => {
      const originalResponse = new Response("test", { status: 200 });
      const request = new Request("https://example.com", {
        headers: {
          Origin: "http://localhost:5173",
        },
      });

      const result = addSecurityHeaders(originalResponse, request);

      expect(result.headers.get("Access-Control-Allow-Origin")).toBe(
        "http://localhost:5173",
      );
      // Preflight-only headers should NOT be set on regular responses
      expect(result.headers.get("Access-Control-Allow-Methods")).toBeNull();
      expect(result.headers.get("Access-Control-Allow-Headers")).toBeNull();
      expect(result.headers.get("Access-Control-Max-Age")).toBeNull();
    });

    it("should not add CORS headers for disallowed origins", () => {
      const originalResponse = new Response("test", { status: 200 });
      const request = new Request("https://example.com", {
        headers: {
          Origin: "https://evil.example.com",
        },
      });

      const result = addSecurityHeaders(originalResponse, request);

      expect(result.headers.get("Access-Control-Allow-Origin")).toBeNull();
      // Preflight-only headers should NOT be set on regular responses
      expect(result.headers.get("Access-Control-Allow-Methods")).toBeNull();
      expect(result.headers.get("Access-Control-Allow-Headers")).toBeNull();
      expect(result.headers.get("Access-Control-Max-Age")).toBeNull();
    });

    it("should handle requests without origin header", () => {
      const originalResponse = new Response("test", { status: 200 });
      const request = new Request("https://example.com");

      const result = addSecurityHeaders(originalResponse, request);

      expect(result.headers.get("Access-Control-Allow-Origin")).toBeNull();
      // Preflight-only headers should NOT be set on regular responses
      expect(result.headers.get("Access-Control-Allow-Methods")).toBeNull();
    });

    it("should work without request parameter", () => {
      const originalResponse = new Response("test", { status: 200 });

      const result = addSecurityHeaders(originalResponse);

      expect(result.status).toBe(200);
      expect(result.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(result.headers.get("Access-Control-Allow-Origin")).toBeNull();
    });

    it("should preserve original response body and status", () => {
      const originalResponse = new Response("original content", {
        status: 201,
        statusText: "Created",
      });

      const result = addSecurityHeaders(originalResponse);

      expect(result.status).toBe(201);
      expect(result.statusText).toBe("Created");
      expect(result.body).toBe(originalResponse.body);
    });

    it("should preserve existing headers while adding security headers", () => {
      const originalResponse = new Response("test", {
        status: 200,
        headers: {
          "Custom-Header": "custom-value",
          "Content-Type": "text/plain",
        },
      });

      const result = addSecurityHeaders(originalResponse);

      expect(result.headers.get("Custom-Header")).toBe("custom-value");
      expect(result.headers.get("Content-Type")).toBe("text/plain");
      expect(result.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(result.headers.get("Cache-Control")).toBe("no-store");
    });

    it("should preserve explicit Cache-Control header if already set", () => {
      const originalResponse = new Response("test", {
        headers: { "Cache-Control": "public, max-age=60" },
      });

      const result = addSecurityHeaders(originalResponse);

      expect(result.headers.get("Cache-Control")).toBe("public, max-age=60");
    });
  });

  describe("handleCorsPreflightRequest", () => {
    it("should handle valid preflight request", () => {
      const request = new Request("https://api.example.com", {
        method: "OPTIONS",
        headers: {
          Origin: "http://localhost:5173",
        },
      });

      const result = handleCorsPreflightRequest(request);

      expect(result.status).toBe(204);
      expect(result.headers.get("Access-Control-Allow-Origin")).toBe(
        "http://localhost:5173",
      );
      expect(result.headers.get("Access-Control-Allow-Methods")).toBe(
        "POST, OPTIONS",
      );
      expect(result.headers.get("Access-Control-Allow-Headers")).toBe(
        "Content-Type",
      );
      expect(result.headers.get("Access-Control-Max-Age")).toBe("86400");
      expect(result.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(result.headers.get("Strict-Transport-Security")).toContain(
        "max-age=31536000",
      );
      expect(result.headers.get("Vary")).toBe("Origin");
    });

    it("should reject preflight request from disallowed origin", () => {
      const request = new Request("https://api.example.com", {
        method: "OPTIONS",
        headers: {
          Origin: "https://evil.example.com",
        },
      });

      const result = handleCorsPreflightRequest(request);

      expect(result.status).toBe(403);
      expect(result.headers.get("Vary")).toBe("Origin");
      expect(result.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(result.headers.get("Cache-Control")).toBe("no-store");
    });

    it("should reject preflight request without origin", () => {
      const request = new Request("https://api.example.com", {
        method: "OPTIONS",
      });

      const result = handleCorsPreflightRequest(request);

      expect(result.status).toBe(403);
    });

    it("should handle all allowed origins", () => {
      const allowedOrigins = [
        "http://localhost:5173",
        "http://localhost:3000",
        "https://feedfinder.programarch.com",
        "https://feedfinder.takuan-osho.com",
        "https://feedfinder.takuan-osho.net",
      ];

      allowedOrigins.forEach((origin) => {
        const request = new Request("https://api.example.com", {
          method: "OPTIONS",
          headers: {
            Origin: origin,
          },
        });

        const result = handleCorsPreflightRequest(request);

        expect(result.status).toBe(204);
        expect(result.headers.get("Access-Control-Allow-Origin")).toBe(origin);
      });
    });
  });
});
