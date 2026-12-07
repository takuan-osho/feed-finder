import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AppError } from "../types";
import {
  createErrorResponse,
  createUnhandledExceptionResponse,
  generateErrorId,
} from "./errors";

// Type for error response JSON
interface ErrorResponseData {
  success: false;
  error: string;
  errorId: string;
}

describe("http/errors", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {
      // Mock implementation - intentionally empty for testing
    });
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    vi.restoreAllMocks();
  });

  describe("createErrorResponse", () => {
    it("should handle INVALID_REQUEST_BODY error", async () => {
      const error = {
        type: "INVALID_REQUEST_BODY" as const,
        message: "Request body is invalid",
      };

      const response = createErrorResponse(error);

      expect(response.status).toBe(400);

      const responseData = (await response.json()) as ErrorResponseData;
      expect(responseData.success).toBe(false);
      expect(responseData.error).toBe(
        "Invalid request. Please check your input and try again.",
      );
      expect(typeof responseData.errorId).toBe("string");
      expect(responseData.errorId.length).toBeGreaterThan(0);
    });

    it("should handle MISSING_URL error", async () => {
      const error = {
        type: "MISSING_URL" as const,
        message: "URL is required",
      };

      const response = createErrorResponse(error);

      expect(response.status).toBe(400);

      const responseData = (await response.json()) as ErrorResponseData;
      expect(responseData.error).toBe(
        "Invalid request. Please check your input and try again.",
      );
    });

    it("should handle INVALID_URL_FORMAT error", async () => {
      const error = {
        type: "INVALID_URL_FORMAT" as const,
        message: "URL format is invalid",
      };

      const response = createErrorResponse(error);

      expect(response.status).toBe(400);
    });

    it("should handle URL_NOT_PERMITTED error", async () => {
      const error = {
        type: "URL_NOT_PERMITTED" as const,
        message: "Access to this URL is not permitted",
      };

      const response = createErrorResponse(error);

      expect(response.status).toBe(400);
    });

    it("should handle FETCH_FAILED error", async () => {
      const error = {
        type: "FETCH_FAILED" as const,
        message: "HTTP 500",
        status: 500,
      };

      const response = createErrorResponse(error);

      expect(response.status).toBe(502);

      const responseData = (await response.json()) as ErrorResponseData;
      expect(responseData.error).toBe(
        "Unable to access the requested URL. Please try again later.",
      );
    });

    it("should handle FETCH_FAILED with 404 status", async () => {
      const error = {
        type: "FETCH_FAILED" as const,
        message: "HTTP 404",
        status: 404,
      };

      const response = createErrorResponse(error);

      expect(response.status).toBe(404);
    });

    it("should not map FETCH_FAILED with 404 substring in message to 404 when status is not 404", async () => {
      const error = {
        type: "FETCH_FAILED" as const,
        message: "Redirect target 4040 failed",
        status: 502,
      };

      const response = createErrorResponse(error);

      expect(response.status).toBe(502);
    });

    it("should include request_id in error log when provided", () => {
      createErrorResponse(
        { type: "NETWORK_ERROR" as const, message: "Connection failed" },
        "ray-err-1",
      );

      const parsed = JSON.parse(consoleErrorSpy.mock.calls[0][0] as string) as {
        request_id?: string;
      };
      expect(parsed.request_id).toBe("ray-err-1");
    });

    it("should handle NETWORK_ERROR", async () => {
      const error = {
        type: "NETWORK_ERROR" as const,
        message: "Connection failed",
      };

      const response = createErrorResponse(error);

      expect(response.status).toBe(500);

      const responseData = (await response.json()) as ErrorResponseData;
      expect(responseData.error).toBe(
        "Unable to access the requested URL. Please try again later.",
      );
    });

    it("should handle TIMEOUT_ERROR", async () => {
      const error = {
        type: "TIMEOUT_ERROR" as const,
        message: "Request timed out",
      };

      const response = createErrorResponse(error);

      expect(response.status).toBe(408);

      const responseData = (await response.json()) as ErrorResponseData;
      expect(responseData.error).toBe(
        "Unable to access the requested URL. Please try again later.",
      );
    });

    it("should handle PARSING_ERROR", async () => {
      const error = {
        type: "PARSING_ERROR" as const,
        message: "Failed to parse response",
      };

      const response = createErrorResponse(error);

      expect(response.status).toBe(500);

      const responseData = (await response.json()) as ErrorResponseData;
      expect(responseData.error).toBe(
        "Unable to analyze the website content. Please try a different URL.",
      );
    });

    it("should map PAYLOAD_TOO_LARGE to 413 with a generic message", async () => {
      const response = createErrorResponse({
        type: "PAYLOAD_TOO_LARGE",
        message: "Request body exceeds 8192 bytes (content-length: 99999)",
      });

      expect(response.status).toBe(413);
      const responseData = (await response.json()) as ErrorResponseData;
      expect(responseData.success).toBe(false);
      expect(responseData.error).toBe(
        "Request is too large. Please shorten your input and try again.",
      );
      expect(JSON.stringify(responseData)).not.toContain("99999");
    });

    it("should map UNSUPPORTED_MEDIA_TYPE to 415 with a generic message", async () => {
      const response = createErrorResponse({
        type: "UNSUPPORTED_MEDIA_TYPE",
        message: "Unsupported content-type: text/plain",
      });

      expect(response.status).toBe(415);
      const responseData = (await response.json()) as ErrorResponseData;
      expect(responseData.success).toBe(false);
      expect(responseData.error).toBe(
        "Unsupported request format. Please send a JSON request.",
      );
      expect(JSON.stringify(responseData)).not.toContain("text/plain");
    });

    it("should map URL_TOO_LONG to 400 with the generic input message", async () => {
      const response = createErrorResponse({
        type: "URL_TOO_LONG",
        message: "URL length 5000 exceeds 2048",
      });

      expect(response.status).toBe(400);
      const responseData = (await response.json()) as ErrorResponseData;
      expect(responseData.error).toBe(
        "Invalid request. Please check your input and try again.",
      );
    });

    it("should handle unknown error types", async () => {
      const error = {
        type: "UNKNOWN_ERROR" as AppError["type"],
        message: "Something went wrong",
      };

      const response = createErrorResponse(error);

      expect(response.status).toBe(500);

      const responseData = (await response.json()) as ErrorResponseData;
      expect(responseData.error).toBe(
        "An unexpected error occurred. Please try again later.",
      );
    });

    it("should log error details as a structured JSON line", () => {
      const error = {
        type: "NETWORK_ERROR" as const,
        message: "Connection refused",
      };

      createErrorResponse(error);

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      const logCall = consoleErrorSpy.mock.calls[0][0];
      expect(typeof logCall).toBe("string");
      const parsed = JSON.parse(logCall as string) as {
        level: string;
        msg: string;
        error_type: string;
        details: string;
        error_id: string;
      };
      expect(parsed.level).toBe("error");
      expect(parsed.msg).toBe("error_response");
      expect(parsed.error_type).toBe("NETWORK_ERROR");
      expect(parsed.details).toBe("Connection refused");
      expect(parsed.error_id).toMatch(/^[a-z0-9]{9}$/);
    });

    it("should generate unique error IDs", async () => {
      const error = {
        type: "NETWORK_ERROR" as const,
        message: "Test error",
      };

      const response1 = createErrorResponse(error);
      const response2 = createErrorResponse(error);

      // Extract error IDs from responses
      const getErrorId = async (response: Response) => {
        const data = (await response.clone().json()) as { errorId: string };
        return data.errorId;
      };

      // Error IDs should be different (though this is probabilistic)
      const [id1, id2] = await Promise.all([
        getErrorId(response1),
        getErrorId(response2),
      ]);
      expect(id1).not.toBe(id2);
    });

    it("should return JSON response with correct structure", async () => {
      const error = {
        type: "NETWORK_ERROR" as const,
        message: "Test error",
      };

      const response = createErrorResponse(error);

      expect(response.headers.get("Content-Type")).toContain(
        "application/json",
      );

      const responseData = (await response.json()) as ErrorResponseData;
      expect(responseData).toHaveProperty("success", false);
      expect(responseData).toHaveProperty("error");
      expect(responseData).toHaveProperty("errorId");
      expect(typeof responseData.errorId).toBe("string");
    });
  });

  describe("generateErrorId", () => {
    it("should generate exactly 9 base-36 characters", () => {
      const errorId = generateErrorId();

      expect(errorId).toMatch(/^[a-z0-9]{9}$/);
    });

    it("should reject random bytes that would bias character selection", () => {
      const bytes = [0, 35, 36, 71, 251, 252, 255, 1, 2, 3, 4, 5];
      let offset = 0;

      vi.spyOn(crypto, "getRandomValues").mockImplementation(
        <T extends ArrayBufferView | null>(array: T): T => {
          if (!(array instanceof Uint8Array)) {
            throw new TypeError("Expected Uint8Array");
          }

          for (let index = 0; index < array.length; index += 1) {
            array[index] = bytes[offset] ?? 0;
            offset += 1;
          }

          return array as T;
        },
      );

      expect(generateErrorId()).toBe("0z0zz1234");
    });
  });

  describe("createUnhandledExceptionResponse", () => {
    interface UnhandledLog {
      level: string;
      msg: string;
      error_id: string;
      error_name: string;
      error_message: string;
      stack?: string;
      request_id?: string;
    }

    const lastLog = (): UnhandledLog =>
      JSON.parse(consoleErrorSpy.mock.calls[0][0] as string) as UnhandledLog;

    it("returns a generic 500 body whose errorId matches the single log line", async () => {
      const error = new TypeError("secret detail: db password=hunter2");

      const response = createUnhandledExceptionResponse(error, "ray-123");

      expect(response.status).toBe(500);
      const text = await response.text();
      expect(text).not.toContain("hunter2");
      expect(text).not.toContain("TypeError");
      expect(text).not.toContain("errors.test.ts"); // no stack frames
      const body = JSON.parse(text) as ErrorResponseData;
      expect(body).toEqual({
        success: false,
        error: "An unexpected error occurred. Please try again later.",
        errorId: expect.stringMatching(/^[0-9a-z]{9}$/),
      });

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      const log = lastLog();
      expect(log.level).toBe("error");
      expect(log.msg).toBe("unhandled_exception");
      expect(log.error_id).toBe(body.errorId);
      expect(log.error_name).toBe("TypeError");
      expect(log.error_message).toBe("secret detail: db password=hunter2");
      expect(log.stack).toContain("TypeError");
      expect(log.request_id).toBe("ray-123");
    });

    it("handles non-Error throw values", async () => {
      const response = createUnhandledExceptionResponse("plain string");

      expect(response.status).toBe(500);
      expect(await response.text()).not.toContain("plain string");
      const log = lastLog();
      expect(log.error_name).toBe("NonError");
      expect(log.error_message).toBe("plain string");
      expect(log.stack).toBeUndefined();
      expect(log).not.toHaveProperty("request_id");
    });
  });
});
