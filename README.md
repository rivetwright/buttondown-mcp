# buttondown-mcp

An MCP server for the Buttondown newsletter API that can read and draft, and can never send.

![Codex using buttondown-mcp to list newsletter issues and save a draft](docs/demo.gif)

_Demo: Codex CLI listing newsletter issues and saving a draft. [Watch the full video](https://github.com/rivetwright/buttondown-mcp/releases/tag/v0.1.1)._

## Safety design

`create_draft_email` always sends `status: "draft"`. Buttondown's API defaults new emails to `about_to_send`, which sends immediately. A test verifies the draft status on the wire. The tool refuses a response whose status is not `draft`.

There is no send, schedule, publish, update, or delete tool. The HTTP client only makes GET and POST requests; a test scans `src` for those paths. Set `BUTTONDOWN_READ_ONLY=1` to remove both write tools.

`add_subscriber` may trigger a confirmation email, depending on the newsletter's settings. The API key is never logged.

## Tools

| Tool                 | Type  | Inputs                                              | Returns                                               |
| -------------------- | ----- | --------------------------------------------------- | ----------------------------------------------------- |
| `list_emails`        | Read  | Optional `status`, `page`, `ordering`               | Count, next page, and email summaries                 |
| `get_email`          | Read  | `id`; optional `include_analytics` (default `true`) | Email body and analytics, when requested              |
| `list_subscribers`   | Read  | Optional `type`, `tag`, `email_address`, `page`     | Count, next page, and subscriber summaries            |
| `get_subscriber`     | Read  | `id_or_email`                                       | Subscriber details                                    |
| `create_draft_email` | Write | `subject`, `body`; optional `description`           | Draft ID, subject, status, and URL                    |
| `add_subscriber`     | Write | `email_address`; optional `tags`, `notes`           | Subscriber ID, email address, type, and creation date |

## Install

You need Node 22+ and a Buttondown API key from **API > Keys** (https://buttondown.com/keys) in Buttondown.

Run it with npx, no install needed:

```sh
npx -y @rivetwright/buttondown-mcp
```

To work from a clone instead, run `npm ci` and `npm run build`, then point your client at `dist/index.js`.

## Client configuration

Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "buttondown": {
      "command": "npx",
      "args": ["-y", "@rivetwright/buttondown-mcp"],
      "env": { "BUTTONDOWN_API_KEY": "your-api-key" }
    }
  }
}
```

Cursor (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "buttondown": {
      "command": "node",
      "args": ["/absolute/path/to/buttondown-mcp/dist/index.js"],
      "env": { "BUTTONDOWN_API_KEY": "your-api-key" }
    }
  }
}
```

## Environment variables

| Variable               | Requirement | Description                                                           |
| ---------------------- | ----------- | --------------------------------------------------------------------- |
| `BUTTONDOWN_API_KEY`   | Required    | Buttondown API key                                                    |
| `BUTTONDOWN_READ_ONLY` | Optional    | `1`, `true`, or `yes` removes both write tools                        |
| `BUTTONDOWN_BASE_URL`  | Optional    | API base URL; defaults to `https://api.buttondown.com/v1`. For tests. |

To run in read-only mode, set `BUTTONDOWN_READ_ONLY` to `1` in the client's `env` block. It removes `create_draft_email` and `add_subscriber`, leaving the 4 read tools.

## Troubleshooting

- `create_draft_email` fails with 403 `email_not_confirmed`: Buttondown blocks draft creation until the account email is confirmed. Confirm it from the email Buttondown sent, then retry.

## Development

```sh
npm ci
npm run build
npm test
npm run smoke
npm run gen:types
npm run spec:check
```

`npm test` runs unit, in-memory MCP, and stdio protocol tests without network access. `npm run smoke` runs against the live API, needs `BUTTONDOWN_API_KEY`, creates one draft, and deletes it. `npm run gen:types` regenerates types from the pinned API spec. `npm run spec:check` compares the pinned and current API specs.

## Example prompts

- "What were the open rates of my last 3 issues?"
- "Who subscribed this week?"
- "Draft an issue from these notes: ..."

## License

MIT
