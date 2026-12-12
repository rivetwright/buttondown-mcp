import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

type RecordedRequest = {
  method: string | undefined;
  url: string | undefined;
  authorization: string | undefined;
  body: unknown;
};

const entry = resolve("dist/index.js");
const email = {
  id: "em_1",
  subject: "Issue 1",
  status: "sent",
  publish_date: "2026-01-01T00:00:00Z",
  absolute_url: "https://buttondown.com/example/archive/issue-1",
  body: "Hello",
};
const subscriber = {
  id: "sub_1",
  email_address: "reader@example.com",
  type: "regular",
  creation_date: "2026-01-02T00:00:00Z",
  tags: ["vip"],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function jsonText(result: Awaited<ReturnType<Client["callTool"]>>): unknown {
  expect(result.isError).not.toBe(true);
  if (!Array.isArray(result.content)) throw new Error("Expected tool content");
  const content: unknown = result.content[0];
  if (!isRecord(content) || content.type !== "text" || typeof content.text !== "string") {
    throw new Error("Expected a JSON text result");
  }
  return JSON.parse(content.text);
}

describe("built server over stdio", () => {
  let httpServer: Server;
  let client: Client;
  let baseUrl: string;
  const requests: RecordedRequest[] = [];

  function transport(extraEnv: Record<string, string> = {}): StdioClientTransport {
    return new StdioClientTransport({
      command: process.execPath,
      args: [entry],
      env: {
        PATH: process.env.PATH ?? "",
        BUTTONDOWN_API_KEY: "test-key",
        BUTTONDOWN_BASE_URL: baseUrl,
        ...extraEnv,
      },
    });
  }

  beforeAll(async () => {
    if (!existsSync(entry)) throw new Error("run npm run build first");

    httpServer = createServer(async (request, response) => {
      let rawBody = "";
      for await (const chunk of request) rawBody += String(chunk);
      const body: unknown = rawBody ? JSON.parse(rawBody) : undefined;
      requests.push({
        method: request.method,
        url: request.url,
        authorization: request.headers.authorization,
        body,
      });

      let status = 200;
      let payload: unknown;
      if (request.method === "GET" && request.url === "/v1/emails") {
        payload = { count: 1, next: null, previous: null, results: [email] };
      } else if (request.method === "GET" && request.url === "/v1/emails/em_1") {
        payload = email;
      } else if (request.method === "GET" && request.url === "/v1/emails/em_1/analytics") {
        payload = { recipients: 10, deliveries: 10, opens: 5, clicks: 2 };
      } else if (request.method === "GET" && request.url === "/v1/subscribers") {
        payload = { count: 1, next: null, previous: null, results: [subscriber] };
      } else if (request.method === "GET" && request.url === "/v1/subscribers/sub_1") {
        payload = subscriber;
      } else if (request.method === "POST" && request.url === "/v1/emails") {
        status = 201;
        if (!isRecord(body)) throw new Error("Expected a JSON object");
        payload = {
          id: "em_new",
          subject: body.subject,
          body: body.body,
          status: body.status,
          absolute_url: "https://buttondown.com/example/archive/draft",
        };
      } else if (request.method === "POST" && request.url === "/v1/subscribers") {
        status = 201;
        if (!isRecord(body)) throw new Error("Expected a JSON object");
        payload = {
          id: "sub_new",
          email_address: body.email_address,
          type: "regular",
          creation_date: "2026-01-03T00:00:00Z",
          tags: body.tags ?? [],
        };
      } else {
        status = 404;
        payload = { detail: "Not found" };
      }
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(payload));
    });
    await new Promise<void>((resolveListen) => httpServer.listen(0, "127.0.0.1", resolveListen));
    const listening = httpServer.address();
    if (!listening || typeof listening === "string") throw new Error("Expected a TCP port");
    baseUrl = `http://127.0.0.1:${listening.port}/v1`;

    client = new Client({ name: "stdio-test", version: "0.0.0" });
    await client.connect(transport());
  });

  afterAll(async () => {
    await client?.close();
    if (httpServer?.listening) await new Promise<void>((done) => httpServer.close(() => done()));
  });

  it("lists exactly the six public tools", async () => {
    expect((await client.listTools()).tools.map((tool) => tool.name).sort()).toEqual([
      "add_subscriber",
      "create_draft_email",
      "get_email",
      "get_subscriber",
      "list_emails",
      "list_subscribers",
    ]);
  });

  it("reads emails, analytics, and subscribers through MCP", async () => {
    expect(jsonText(await client.callTool({ name: "list_emails" }))).toMatchObject({
      count: 1,
      emails: [{ subject: "Issue 1" }],
    });
    expect(
      jsonText(await client.callTool({ name: "get_email", arguments: { id: "em_1" } })),
    ).toMatchObject({ id: "em_1", analytics: { opens: 5 } });
    expect(jsonText(await client.callTool({ name: "list_subscribers" }))).toMatchObject({
      subscribers: [{ email_address: "reader@example.com" }],
    });
    expect(
      jsonText(
        await client.callTool({ name: "get_subscriber", arguments: { id_or_email: "sub_1" } }),
      ),
    ).toMatchObject({ id: "sub_1", tags: ["vip"] });
  });

  it("forces draft status on the HTTP request and MCP result", async () => {
    expect(
      jsonText(
        await client.callTool({
          name: "create_draft_email",
          arguments: { subject: "Draft from test", body: "Body" },
        }),
      ),
    ).toMatchObject({ status: "draft" });
    expect(
      requests.find((request) => request.method === "POST" && request.url === "/v1/emails"),
    ).toMatchObject({ body: { subject: "Draft from test", body: "Body", status: "draft" } });
  });

  it("sends the token on every HTTP request", () => {
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.every((request) => request.authorization === "Token test-key")).toBe(true);
  });

  it("exposes only four read tools in read-only mode", async () => {
    const readOnlyClient = new Client({ name: "read-only-stdio-test", version: "0.0.0" });
    try {
      await readOnlyClient.connect(transport({ BUTTONDOWN_READ_ONLY: "1" }));
      expect((await readOnlyClient.listTools()).tools.map((tool) => tool.name).sort()).toEqual([
        "get_email",
        "get_subscriber",
        "list_emails",
        "list_subscribers",
      ]);
    } finally {
      await readOnlyClient.close();
    }
  });

  it("fails without an API key and keeps stdout empty", () => {
    const child = spawnSync(process.execPath, [entry], {
      env: { PATH: process.env.PATH ?? "" },
      encoding: "utf8",
      timeout: 10000,
    });
    expect(child.status).toBe(1);
    expect(child.stderr).toContain("BUTTONDOWN_API_KEY");
    expect(child.stderr).toContain("API > Keys");
    expect(child.stderr).not.toContain(["Settings", "API"].join(" > "));
    expect(child.stdout).toBe("");
  });
});
