import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ButtondownClient } from "./client.js";
import { registerReadTools } from "./tools/read.js";

export interface ServerOptions {
  client: ButtondownClient;
  readOnly?: boolean;
}

export function createServer(options: ServerOptions): McpServer {
  const server = new McpServer({ name: "buttondown-mcp", version: "0.1.0" });
  registerReadTools(server, options.client);
  return server;
}
