import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ButtondownClient } from "./client.js";
import { registerReadTools } from "./tools/read.js";
import { registerWriteTools } from "./tools/write.js";

export interface ServerOptions {
  client: ButtondownClient;
  readOnly?: boolean;
}

export function createServer(options: ServerOptions): McpServer {
  const server = new McpServer({ name: "buttondown-mcp", version: "0.1.0" });
  registerReadTools(server, options.client);
  if (options.readOnly !== true) registerWriteTools(server, options.client);
  return server;
}
