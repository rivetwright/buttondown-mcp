import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ButtondownClient } from "../src/client.js";
import { createServer } from "../src/server.js";

describe("server", () => {
  let server: ReturnType<typeof createServer>;
  let client: Client;

  beforeEach(async () => {
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    server = createServer({
      client: new ButtondownClient({ apiKey: "test-key", baseUrl: "https://api.example.test/v1" }),
    });
    client = new Client({ name: "test", version: "0.0.0" });
    await server.connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    await server.close();
  });

  it("lists exactly the six default tools", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "add_subscriber",
      "create_draft_email",
      "get_email",
      "get_subscriber",
      "list_emails",
      "list_subscribers",
    ]);
  });

  it("lists exactly the four read tools in read-only mode", async () => {
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    const readOnlyServer = createServer({
      client: new ButtondownClient({ apiKey: "test-key", baseUrl: "https://api.example.test/v1" }),
      readOnly: true,
    });
    const readOnlyClient = new Client({ name: "read-only-test", version: "0.0.0" });
    try {
      await readOnlyServer.connect(serverTransport);
      await readOnlyClient.connect(clientTransport);
      const { tools } = await readOnlyClient.listTools();
      expect(tools.map((tool) => tool.name).sort()).toEqual([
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
