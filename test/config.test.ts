import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

describe("loadConfig", () => {
  it("rejects a missing API key", () => {
    let message: string | undefined;
    try {
      loadConfig({});
    } catch (error) {
      if (error instanceof Error) message = error.message;
    }
    expect(message).toBe(
      "BUTTONDOWN_API_KEY is not set. Create an API key in Buttondown under API > Keys (https://buttondown.com/keys) and pass it in the MCP server's env.",
    );
    expect(message).not.toContain("Settings");
  });

  it("rejects a blank API key", () => {
    expect(() => loadConfig({ BUTTONDOWN_API_KEY: "  " })).toThrow("BUTTONDOWN_API_KEY");
  });

  it("uses the default base URL and trims the key", () => {
    expect(loadConfig({ BUTTONDOWN_API_KEY: " test-key " })).toEqual({
      apiKey: "test-key",
      baseUrl: "https://api.buttondown.com/v1",
      readOnly: false,
    });
  });

  it("removes trailing slashes from a custom base URL", () => {
    expect(
      loadConfig({
        BUTTONDOWN_API_KEY: "test-key",
        BUTTONDOWN_BASE_URL: "https://api.example.test/v1///",
      }).baseUrl,
    ).toBe("https://api.example.test/v1");
  });

  it.each(["1", "TRUE", "yes"])("enables read-only mode for %s", (value) => {
    expect(
      loadConfig({ BUTTONDOWN_API_KEY: "test-key", BUTTONDOWN_READ_ONLY: value }).readOnly,
    ).toBe(true);
  });

  it.each(["0", undefined])("disables read-only mode for %s", (value) => {
    expect(
      loadConfig({ BUTTONDOWN_API_KEY: "test-key", BUTTONDOWN_READ_ONLY: value }).readOnly,
    ).toBe(false);
  });
});
