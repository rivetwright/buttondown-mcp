export interface Config {
  apiKey: string;
  baseUrl: string;
  readOnly: boolean;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const apiKey = env.BUTTONDOWN_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "BUTTONDOWN_API_KEY is not set. Create an API key in Buttondown under API > Keys (https://buttondown.com/keys) and pass it in the MCP server's env.",
    );
  }

  const baseUrl = (env.BUTTONDOWN_BASE_URL || "https://api.buttondown.com/v1").replace(/\/+$/, "");
  const readOnly = ["1", "true", "yes"].includes(
    env.BUTTONDOWN_READ_ONLY?.trim().toLowerCase() ?? "",
  );

  return { apiKey, baseUrl, readOnly };
}
