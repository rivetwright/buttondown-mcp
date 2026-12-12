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

  it("lists exactly the four read tools", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "get_email",
      "get_subscriber",
      "list_emails",
      "list_subscribers",
    ]);
  });
});
