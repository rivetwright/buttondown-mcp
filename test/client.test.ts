import { describe, expect, it, vi } from "vitest";
import { ButtondownClient, ButtondownError, pageFromNext } from "../src/client.js";

const baseUrl = "https://api.example.test/v1";

function jsonResponse(body: unknown, status = 200, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

describe("ButtondownClient", () => {
  it.each([0, -1, 1.5])("rejects invalid maxAttempts %s", (maxAttempts) => {
    expect(() => new ButtondownClient({ apiKey: "test-key", baseUrl, maxAttempts })).toThrow(
      "maxAttempts must be a positive integer",
    );
  });

  it("lists emails with repeated status parameters and authentication", async () => {
    const page = { results: [], count: 0 };
    const fakeFetch = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(page));
    const client = new ButtondownClient({ apiKey: "test-key", baseUrl, fetch: fakeFetch });

    await expect(client.listEmails({ status: ["draft", "sent"], page: 2 })).resolves.toEqual(page);
    expect(fakeFetch).toHaveBeenCalledOnce();
    const [url, options] = fakeFetch.mock.calls[0]!;
    expect(String(url)).toBe(`${baseUrl}/emails?status=draft&status=sent&page=2`);
    expect(options).toMatchObject({
      method: "GET",
      headers: { Authorization: "Token test-key", Accept: "application/json" },
    });
  });

  it("encodes a subscriber email in the path", async () => {
    const fakeFetch = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({}));
    const client = new ButtondownClient({ apiKey: "test-key", baseUrl, fetch: fakeFetch });

    await client.getSubscriber("a+b@example.com");
    expect(String(fakeFetch.mock.calls[0]![0])).toBe(`${baseUrl}/subscribers/a%2Bb%40example.com`);
  });

  it("creates an email with an explicit draft status", async () => {
    const email = { id: "1", subject: "Hi", status: "draft" };
    const fakeFetch = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(email));
    const client = new ButtondownClient({ apiKey: "test-key", baseUrl, fetch: fakeFetch });

    await expect(
      client.createEmail({ subject: "Hi", body: "x", status: "draft" }),
    ).resolves.toEqual(email);
    expect(fakeFetch.mock.calls[0]![0]).toBe(`${baseUrl}/emails`);
    expect(fakeFetch.mock.calls[0]![1]).toMatchObject({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject: "Hi", body: "x", status: "draft" }),
    });
  });

  it.each([{ subject: "Hi" }, { subject: "Hi", status: "sent" as const }])(
    "forces draft status for input %o",
    async (input) => {
      const fakeFetch = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({}));
      const client = new ButtondownClient({ apiKey: "test-key", baseUrl, fetch: fakeFetch });

      await client.createEmail(input);
      expect(JSON.parse(String(fakeFetch.mock.calls[0]![1]?.body))).toMatchObject({
        subject: "Hi",
        status: "draft",
      });
    },
  );

  it("maps a JSON API error without exposing the key", async () => {
    const fakeFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ detail: "Invalid token" }, 401));
    const client = new ButtondownClient({ apiKey: "test-key", baseUrl, fetch: fakeFetch });

    const result = client.listEmails();
    await expect(result).rejects.toBeInstanceOf(ButtondownError);
    await expect(result).rejects.toMatchObject({
      status: 401,
      message: "Buttondown API error 401: Invalid token",
    });
    await expect(result).rejects.not.toThrow("test-key");
  });

  it("redacts a key echoed by an API error", async () => {
    const fakeFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ detail: "Request used test-key" }, 400));
    const client = new ButtondownClient({ apiKey: "test-key", baseUrl, fetch: fakeFetch });

    await expect(client.listEmails()).rejects.not.toThrow("test-key");
  });

  it("uses a non-JSON response body in an API error", async () => {
    const fakeFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("Gone away", { status: 404 }));
    const client = new ButtondownClient({ apiKey: "test-key", baseUrl, fetch: fakeFetch });

    await expect(client.getEmail("missing")).rejects.toMatchObject({
      status: 404,
      message: "Buttondown API error 404: Gone away",
    });
  });

  it("returns undefined for a 204 response", async () => {
    const fakeFetch = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    const client = new ButtondownClient({ apiKey: "test-key", baseUrl, fetch: fakeFetch });

    await expect(client.getEmail("empty")).resolves.toBeUndefined();
  });

  it("retries a 429 after the Retry-After delay", async () => {
    const page = { results: [], count: 0 };
    const fakeFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ detail: "Slow down" }, 429, { "Retry-After": "2" }))
      .mockResolvedValueOnce(jsonResponse(page));
    const sleep = vi.fn<(ms: number) => Promise<void>>().mockResolvedValue(undefined);
    const client = new ButtondownClient({ apiKey: "test-key", baseUrl, fetch: fakeFetch, sleep });

    await expect(client.listEmails()).resolves.toEqual(page);
    expect(fakeFetch).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledExactlyOnceWith(2000);
  });

  it("stops after three 429 responses", async () => {
    const fakeFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ detail: "Slow down" }, 429));
    const sleep = vi.fn<(ms: number) => Promise<void>>().mockResolvedValue(undefined);
    const client = new ButtondownClient({ apiKey: "test-key", baseUrl, fetch: fakeFetch, sleep });

    await expect(client.listEmails()).rejects.toMatchObject({ status: 429 });
    expect(fakeFetch).toHaveBeenCalledTimes(3);
  });
});

describe("pageFromNext", () => {
  it("reads a page number from the next URL", () => {
    expect(pageFromNext("https://api.buttondown.com/v1/emails?page=3")).toBe(3);
  });

  it("returns null without a page", () => {
    expect(pageFromNext(null)).toBeNull();
    expect(pageFromNext("https://api.buttondown.com/v1/emails")).toBeNull();
  });
});
