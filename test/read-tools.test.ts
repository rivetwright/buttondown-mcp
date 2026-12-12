import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ButtondownClient } from "../src/client.js";
import { createServer } from "../src/server.js";

const baseUrl = "https://api.example.test/v1";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

describe("read tools", () => {
  let server: ReturnType<typeof createServer>;
  let client: Client;
  let responses: Map<string, Response>;
  let requests: string[];

  beforeEach(async () => {
    responses = new Map();
    requests = [];
    const fakeFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      requests.push(url);
      return responses.get(url) ?? jsonResponse({ detail: "Not found" }, 404);
    });
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    server = createServer({
      client: new ButtondownClient({ apiKey: "test-key", baseUrl, fetch: fakeFetch }),
    });
    client = new Client({ name: "test", version: "0.0.0" });
    await server.connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    await server.close();
  });

  async function callJson(name: string, args: Record<string, unknown>): Promise<unknown> {
    const result = await client.callTool({ name, arguments: args });
    expect(result.isError).not.toBe(true);
    if (!Array.isArray(result.content)) throw new Error("Expected content array");
    const content: unknown = result.content[0];
    if (
      !content ||
      typeof content !== "object" ||
      !("type" in content) ||
      content.type !== "text" ||
      !("text" in content) ||
      typeof content.text !== "string"
    )
      throw new Error("Expected text result");
    return JSON.parse(content.text);
  }

  it("lists emails with status and page, projecting five fields", async () => {
    responses.set(
      `${baseUrl}/emails?status=sent&page=2`,
      jsonResponse({
        count: 21,
        next: `${baseUrl}/emails?page=3`,
        results: [
          {
            id: "em_1",
            subject: "News",
            status: "sent",
            publish_date: null,
            absolute_url: "https://example.com/news",
            body: "hidden",
          },
        ],
      }),
    );

    expect(await callJson("list_emails", { status: "sent", page: 2 })).toEqual({
      count: 21,
      next_page: 3,
      emails: [
        {
          id: "em_1",
          subject: "News",
          status: "sent",
          publish_date: null,
          absolute_url: "https://example.com/news",
        },
      ],
    });
    expect(requests).toEqual([`${baseUrl}/emails?status=sent&page=2`]);
  });

  it("gets an email with analytics and an uncut body", async () => {
    responses.set(
      `${baseUrl}/emails/em_1`,
      jsonResponse({
        id: "em_1",
        subject: "News",
        status: "sent",
        publish_date: null,
        absolute_url: "https://example.com/news",
        body: "Hello",
      }),
    );
    responses.set(
      `${baseUrl}/emails/em_1/analytics`,
      jsonResponse({ recipients: 10, deliveries: 9, opens: 5, clicks: 2, unsubscriptions: 1 }),
    );

    expect(await callJson("get_email", { id: "em_1" })).toEqual({
      id: "em_1",
      subject: "News",
      status: "sent",
      publish_date: null,
      absolute_url: "https://example.com/news",
      body: "Hello",
      truncated: false,
      analytics: { recipients: 10, deliveries: 9, opens: 5, clicks: 2, unsubscriptions: 1 },
    });
    expect(requests).toEqual([`${baseUrl}/emails/em_1`, `${baseUrl}/emails/em_1/analytics`]);
  });

  it("cuts a long email body at 20000 characters without requesting analytics", async () => {
    responses.set(
      `${baseUrl}/emails/em_1`,
      jsonResponse({
        id: "em_1",
        subject: "News",
        status: "draft",
        absolute_url: "https://example.com/news",
        body: "x".repeat(25000),
      }),
    );

    expect(await callJson("get_email", { id: "em_1", include_analytics: false })).toEqual({
      id: "em_1",
      subject: "News",
      status: "draft",
      publish_date: null,
      absolute_url: "https://example.com/news",
      body: "x".repeat(20000),
      truncated: true,
      analytics: null,
    });
    expect(requests).toEqual([`${baseUrl}/emails/em_1`]);
  });

  it("keeps the email when analytics returns 404", async () => {
    responses.set(
      `${baseUrl}/emails/em_1`,
      jsonResponse({
        id: "em_1",
        subject: "News",
        status: "draft",
        absolute_url: "https://example.com/news",
        body: "Hello",
      }),
    );
    responses.set(`${baseUrl}/emails/em_1/analytics`, jsonResponse({ detail: "Unavailable" }, 404));

    expect(await callJson("get_email", { id: "em_1" })).toEqual({
      id: "em_1",
      subject: "News",
      status: "draft",
      publish_date: null,
      absolute_url: "https://example.com/news",
      body: "Hello",
      truncated: false,
      analytics: null,
      analytics_error: "Buttondown API error 404: Unavailable",
    });
  });

  it("lists subscribers filtered by tag", async () => {
    responses.set(
      `${baseUrl}/subscribers?tag=vip`,
      jsonResponse({
        count: 1,
        next: null,
        results: [
          {
            id: "sub_1",
            email_address: "reader@example.com",
            type: "regular",
            creation_date: "2026-01-01",
            tags: ["vip"],
            open_rate: 0.5,
            click_rate: null,
            notes: "hidden",
          },
        ],
      }),
    );

    expect(await callJson("list_subscribers", { tag: "vip" })).toEqual({
      count: 1,
      next_page: null,
      subscribers: [
        {
          id: "sub_1",
          email_address: "reader@example.com",
          type: "regular",
          creation_date: "2026-01-01",
          tags: ["vip"],
          open_rate: 0.5,
          click_rate: null,
        },
      ],
    });
    expect(requests).toEqual([`${baseUrl}/subscribers?tag=vip`]);
  });

  it("encodes a subscriber email in the path", async () => {
    responses.set(
      `${baseUrl}/subscribers/a%2Bb%40example.com`,
      jsonResponse({
        id: "sub_1",
        email_address: "a+b@example.com",
        type: "regular",
        creation_date: "2026-01-01",
        tags: [],
        last_open_date: null,
        open_count: 2,
        clicked_count: 1,
      }),
    );

    expect(await callJson("get_subscriber", { id_or_email: "a+b@example.com" })).toEqual({
      id: "sub_1",
      email_address: "a+b@example.com",
      type: "regular",
      creation_date: "2026-01-01",
      tags: [],
      last_open_date: null,
      open_count: 2,
      clicked_count: 1,
      notes: "",
    });
    expect(requests).toEqual([`${baseUrl}/subscribers/a%2Bb%40example.com`]);
  });

  it("returns an API error as a tool error", async () => {
    responses.set(`${baseUrl}/emails`, jsonResponse({ detail: "Unauthorized" }, 401));

    const result = await client.callTool({ name: "list_emails", arguments: {} });
    expect(result.isError).toBe(true);
    expect(result.content).toEqual([
      { type: "text", text: "Buttondown API error 401: Unauthorized" },
    ]);
  });

  it("rejects an empty email id", async () => {
    const result = await client.callTool({ name: "get_email", arguments: { id: "" } });
    expect(result.isError).toBe(true);
    expect(requests).toEqual([]);
  });
});
