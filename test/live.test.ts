import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

function jsonText(result: Awaited<ReturnType<Client["callTool"]>>): unknown {
  expect(result.isError).not.toBe(true);
  if (!Array.isArray(result.content)) throw new Error("Expected tool content");
  const content: unknown = result.content[0];
  if (
    typeof content !== "object" ||
    content === null ||
    !("type" in content) ||
    content.type !== "text" ||
    !("text" in content) ||
    typeof content.text !== "string"
  ) {
    throw new Error("Expected a JSON text result");
  }
  return JSON.parse(content.text);
}

function resourceId(value: unknown): string {
  if (
    typeof value !== "object" ||
    value === null ||
    !("id" in value) ||
    typeof value.id !== "string"
  ) {
    throw new Error("Expected a resource ID");
  }
  return value.id;
}

describe.skipIf(!process.env.BUTTONDOWN_API_KEY)("live Buttondown smoke test", () => {
  const entry = resolve("dist/index.js");
  const apiKey = process.env.BUTTONDOWN_API_KEY ?? "";
  let client: Client;
  let draftId: string | undefined;
  let subscriberId: string | undefined;

  beforeAll(async () => {
    if (!existsSync(entry)) throw new Error("run npm run build first");
    client = new Client({ name: "live-smoke-test", version: "0.0.0" });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [entry],
        env: { PATH: process.env.PATH ?? "", BUTTONDOWN_API_KEY: apiKey },
      }),
    );
  }, 30000);

  afterAll(async () => {
    await client?.close();
    for (const [kind, id] of [
      ["emails", draftId],
      ["subscribers", subscriberId],
    ]) {
      if (!id) continue;
      const response = await fetch(
        `https://api.buttondown.com/v1/${kind}/${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Token ${apiKey}` },
        },
      );
      expect(response.ok).toBe(true);
    }
  }, 30000);

  it("reads lists and creates a draft", async () => {
    jsonText(await client.callTool({ name: "list_emails" }));
    jsonText(await client.callTool({ name: "list_subscribers" }));

    const draft = jsonText(
      await client.callTool({
        name: "create_draft_email",
        arguments: {
          subject: `[smoke] buttondown-mcp ${new Date().toISOString()}`,
          body: "Automated smoke test draft. Safe to delete.",
        },
      }),
    );
    draftId = resourceId(draft);
    expect(draft).toMatchObject({ status: "draft" });

    if (process.env.SMOKE_SUBSCRIBER_EMAIL) {
      const subscriber = jsonText(
        await client.callTool({
          name: "add_subscriber",
          arguments: { email_address: process.env.SMOKE_SUBSCRIBER_EMAIL },
        }),
      );
      subscriberId = resourceId(subscriber);
    }
  }, 30000);
});
