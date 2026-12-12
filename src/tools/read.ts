import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ButtondownClient, pageFromNext } from "../client.js";
import { errorResult, jsonResult } from "./result.js";

const emailStatus = z.enum([
  "draft",
  "managed_by_rss",
  "about_to_send",
  "scheduled",
  "in_flight",
  "paused",
  "deleted",
  "errored",
  "sent",
  "partially_sent",
  "imported",
  "throttled",
  "resending",
  "transactional",
]);

const subscriberType = z.enum([
  "blocked",
  "complained",
  "churning",
  "churned",
  "gifted",
  "unactivated",
  "unpaid",
  "undeliverable",
  "premium",
  "past_due",
  "paused",
  "regular",
  "removed",
  "trialed",
  "unsubscribed",
  "upcoming",
]);

export function registerReadTools(server: McpServer, client: ButtondownClient): void {
  server.registerTool(
    "list_emails",
    {
      title: "List emails",
      description: "List emails with optional status, page, and ordering filters.",
      inputSchema: {
        status: emailStatus.optional(),
        page: z.number().int().min(1).optional(),
        ordering: z.string().optional().describe('For example, "-publish_date".'),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ status, page, ordering }) => {
      try {
        const result = await client.listEmails({
          status: status ? [status] : undefined,
          page,
          ordering,
        });
        return jsonResult({
          count: result.count,
          next_page: pageFromNext(result.next),
          emails: result.results.map((email) => ({
            id: email.id,
            subject: email.subject,
            status: email.status,
            publish_date: email.publish_date ?? null,
            absolute_url: email.absolute_url,
          })),
        });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "get_email",
    {
      title: "Get email",
      description: "Get an email and, by default, its analytics.",
      inputSchema: {
        id: z.string().min(1),
        include_analytics: z.boolean().default(true),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ id, include_analytics }) => {
      try {
        const email = await client.getEmail(id);
        let analytics = null;
        let analytics_error: string | undefined;
        if (include_analytics) {
          try {
            analytics = await client.getEmailAnalytics(id);
          } catch (err) {
            analytics_error = err instanceof Error ? err.message : String(err);
          }
        }
        const truncated = email.body.length > 20000;
        return jsonResult({
          id: email.id,
          subject: email.subject,
          status: email.status,
          publish_date: email.publish_date ?? null,
          absolute_url: email.absolute_url,
          body: truncated ? email.body.slice(0, 20000) : email.body,
          truncated,
          analytics,
          ...(analytics_error !== undefined && { analytics_error }),
        });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "list_subscribers",
    {
      title: "List subscribers",
      description: "List subscribers with optional type, tag, email address, and page filters.",
      inputSchema: {
        type: subscriberType.optional(),
        tag: z.string().optional(),
        email_address: z.string().optional(),
        page: z.number().int().min(1).optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ type, tag, email_address, page }) => {
      try {
        const result = await client.listSubscribers({ type, tag, email_address, page });
        return jsonResult({
          count: result.count,
          next_page: pageFromNext(result.next),
          subscribers: result.results.map((subscriber) => ({
            id: subscriber.id,
            email_address: subscriber.email_address,
            type: subscriber.type,
            creation_date: subscriber.creation_date,
            tags: subscriber.tags,
            open_rate: subscriber.open_rate ?? null,
            click_rate: subscriber.click_rate ?? null,
          })),
        });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "get_subscriber",
    {
      title: "Get subscriber",
      description: "Get a subscriber by ID or email address.",
      inputSchema: { id_or_email: z.string().min(1) },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ id_or_email }) => {
      try {
        const subscriber = await client.getSubscriber(id_or_email);
        return jsonResult({
          id: subscriber.id,
          email_address: subscriber.email_address,
          type: subscriber.type,
          creation_date: subscriber.creation_date,
          tags: subscriber.tags,
          last_open_date: subscriber.last_open_date ?? null,
          open_count: subscriber.open_count ?? null,
          clicked_count: subscriber.clicked_count ?? null,
          notes: subscriber.notes ?? "",
        });
      } catch (err) {
        return errorResult(err);
      }
    },
  );
}
