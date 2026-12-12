import { ButtondownError } from "../client.js";

export function jsonResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

export function errorResult(err: unknown) {
  const message =
    err instanceof ButtondownError
      ? err.message
      : err instanceof Error
        ? `Unexpected error: ${err.message}`
        : String(err);
  return { isError: true as const, content: [{ type: "text" as const, text: message }] };
}
