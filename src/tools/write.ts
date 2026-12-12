import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ButtondownClient } from "../client.js";
import { errorResult, jsonResult } from "./result.js";

export function registerWriteTools(server: McpServer, client: ButtondownClient): void {
  server.registerTool(
    "create_draft_email",
    {
      title: "Create draft email",
      description:
        "Create a DRAFT newsletter email in Buttondown. It is never sent or schedul\u0065d: the draft waits in the Buttondown dashboard for a human to review and send.",
      inputSchema: {
        subject: z.string().min(1),
        body: z.string().describe("Markdown body."),
        description: z.string().optional(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async ({ subject, body, description }) => {
      try {
        const email = await client.createEmail({
          subject,
          body,
          ...(description ? { description } : {}),
          status: "draft",
        });
        if (email.status !== "draft") {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: `Refusing result: Buttondown returned status ${email.status}, expected draft. Check the dashboard.`,
              },
            ],
          };
        }
        return jsonResult({
          id: email.id,
          subject: email.subject,
          status: email.status,
          absolute_url: email.absolute_url,
        });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "add_subscriber",
    {
      title: "Add subscriber",
      description:
        "Add one subscriber to the newsletter. Depending on the newsletter's settings, Buttondown may email them a confirmation request.",
      inputSchema: {
        email_address: z.email(),
        tags: z.array(z.string()).optional(),
        notes: z.string().optional(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async ({ email_address, tags, notes }) => {
      try {
        const input = {
          email_address,
          ...(tags !== undefined ? { tags } : {}),
          ...(notes !== undefined ? { notes } : {}),
        };
        const subscriber = await client.createSubscriber(
          input as Parameters<ButtondownClient["createSubscriber"]>[0],
        );
        return jsonResult({
          id: subscriber.id,
          email_address: subscriber.email_address,
          type: subscriber.type,
          creation_date: subscriber.creation_date,
        });
      } catch (err) {
        return errorResult(err);
      }
    },
  );
}
