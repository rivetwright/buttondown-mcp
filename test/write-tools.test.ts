import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ButtondownClient } from "../src/client.js";
import { createServer } from "../src/server.js";

type Request = { method: string; path: string; body: unknown };

const baseUrl = "https://api.example.test/v1";

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 });
}

describe("write tools", () => {
  let server: ReturnType<typeof createServer>;
  let client: Client;
  let requests: Request[];
  let responses: Map<string, Response>;
  let buttondown: ButtondownClient;

  beforeEach(async () => {
    requests = [];
    responses = new Map();
    const fakeFetch = vi.fn<typeof fetch>(async (input, init) => {
      const path = new URL(String(input)).pathname.slice("/v1".length);
      requests.push({
        method: init?.method ?? "GET",
        path,
        body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      });
      return responses.get(path) ?? jsonResponse({ detail: "Not found" });
    });
    buttondown = new ButtondownClient({ apiKey: "test-key", baseUrl, fetch: fakeFetch });
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    server = createServer({ client: buttondown });
    client = new Client({ name: "test", version: "0.0.0" });
    await server.connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    await server.close();
  });

  it("creates a draft with exactly the requested fields and forced status", async () => {
    responses.set(
      "/emails",
      jsonResponse({
        id: "em_1",
        subject: "Hello",
        status: "draft",
        absolute_url: "https://example.com/draft",
      }),
    );

    const result = await client.callTool({
      name: "create_draft_email",
      arguments: { subject: "Hello", body: "# Hi" },
    });

    expect(result.isError).not.toBe(true);
    expect(requests).toEqual([
      {
        method: "POST",
        path: "/emails",
        body: { subject: "Hello", body: "# Hi", status: "draft" },
      },
    ]);
    expect(result.content).toEqual([
      {
        type: "text",
        text: JSON.stringify(
          {
            id: "em_1",
            subject: "Hello",
            status: "draft",
            absolute_url: "https://example.com/draft",
          },
          null,
          2,
        ),
      },
    ]);
  });

  it("ignores a caller supplied sending status", async () => {
    responses.set(
      "/emails",
      jsonResponse({ id: "em_1", subject: "Hello", status: "draft", absolute_url: "" }),
    );

    await client.callTool({
      name: "create_draft_email",
      arguments: { subject: "Hello", body: "# Hi", status: "about_to_send" },
    });

    expect(requests).toEqual([
      {
        method: "POST",
        path: "/emails",
        body: { subject: "Hello", body: "# Hi", status: "draft" },
      },
    ]);
  });

  it("rejects a non-draft API response", async () => {
    responses.set(
      "/emails",
      jsonResponse({ id: "em_1", subject: "Hello", status: "about_to_send" }),
    );

    const result = await client.callTool({
      name: "create_draft_email",
      arguments: { subject: "Hello", body: "# Hi" },
    });

    expect(result.isError).toBe(true);
    expect(result.content).toEqual([
      {
        type: "text",
        text: "Refusing result: Buttondown returned status about_to_send, expected draft. Check the dashboard.",
      },
    ]);
  });

  it("adds one subscriber and returns four fields", async () => {
    responses.set(
      "/subscribers",
      jsonResponse({
        id: "sub_1",
        email_address: "new@example.com",
        type: "regular",
        creation_date: "2026-01-01",
        tags: ["demo"],
      }),
    );

    const result = await client.callTool({
      name: "add_subscriber",
      arguments: { email_address: "new@example.com", tags: ["demo"] },
    });

    expect(result.isError).not.toBe(true);
    expect(requests).toEqual([
      {
        method: "POST",
        path: "/subscribers",
        body: { email_address: "new@example.com", tags: ["demo"] },
      },
    ]);
    expect(result.content).toEqual([
      {
        type: "text",
        text: JSON.stringify(
          {
            id: "sub_1",
            email_address: "new@example.com",
            type: "regular",
            creation_date: "2026-01-01",
          },
          null,
          2,
        ),
      },
    ]);
  });

  it("rejects an invalid subscriber address before any request", async () => {
    const result = await client.callTool({
      name: "add_subscriber",
      arguments: { email_address: "not-an-email" },
    });

    expect(result.isError).toBe(true);
    expect(requests).toEqual([]);
  });

  it("lists six tools normally and only four read tools in read-only mode", async () => {
    expect((await client.listTools()).tools.map((tool) => tool.name).sort()).toEqual([
      "add_subscriber",
      "create_draft_email",
      "get_email",
      "get_subscriber",
      "list_emails",
      "list_subscribers",
    ]);

    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    const readOnlyServer = createServer({ client: buttondown, readOnly: true });
    const readOnlyClient = new Client({ name: "read-only-test", version: "0.0.0" });
    try {
      await readOnlyServer.connect(serverTransport);
      await readOnlyClient.connect(clientTransport);
      expect((await readOnlyClient.listTools()).tools.map((tool) => tool.name).sort()).toEqual([
        "get_email",
        "get_subscriber",
        "list_emails",
        "list_subscribers",
      ]);
    } finally {
      await readOnlyClient.close();
      await readOnlyServer.close();
    }
  });
});
