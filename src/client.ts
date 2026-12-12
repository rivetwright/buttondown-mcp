import type {
  Analytics,
  Email,
  EmailInput,
  EmailPage,
  EmailStatus,
  Subscriber,
  SubscriberInput,
  SubscriberPage,
  SubscriberType,
} from "./types.js";

export class ButtondownError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, detail: string, code?: string) {
    super(`Buttondown API error ${status}: ${detail}`);
    this.name = "ButtondownError";
    this.status = status;
    this.code = code;
  }
}

export function pageFromNext(next: string | null | undefined): number | null {
  if (!next) return null;
  const page = new URL(next).searchParams.get("page");
  if (page === null || !/^-?\d+$/.test(page)) return null;
  const value = Number(page);
  return Number.isSafeInteger(value) ? value : null;
}

export interface ClientOptions {
  apiKey: string;
  baseUrl: string;
  fetch?: typeof fetch;
  maxAttempts?: number;
  sleep?: (ms: number) => Promise<void>;
}

export class ButtondownClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly maxAttempts: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: ClientOptions) {
    this.apiKey = options.apiKey;
    this.baseUrl = options.baseUrl;
    this.fetchImpl = options.fetch ?? globalThis.fetch;
    this.maxAttempts = options.maxAttempts ?? 3;
    if (!Number.isInteger(this.maxAttempts) || this.maxAttempts < 1) {
      throw new RangeError("maxAttempts must be a positive integer");
    }
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    options: {
      query?: Record<string, string | number | string[] | undefined>;
      body?: unknown;
    } = {},
  ): Promise<T> {
    const url = new URL(this.baseUrl + path);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value === undefined) continue;
      if (Array.isArray(value)) {
        for (const item of value) url.searchParams.append(key, item);
      } else {
        url.searchParams.append(key, String(value));
      }
    }

    const headers: Record<string, string> = {
      Authorization: `Token ${this.apiKey}`,
      Accept: "application/json",
    };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";

    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      const response = await this.fetchImpl(url.toString(), {
        method,
        headers,
        ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
      });

      if (response.status === 429 && attempt < this.maxAttempts) {
        const retryAfter = response.headers.get("Retry-After");
        const seconds = retryAfter === null ? NaN : Number(retryAfter);
        const delay = Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : 1000 * attempt;
        await this.sleep(Math.min(delay, 10000));
        continue;
      }

      if (!response.ok) {
        const responseText = await response.text();
        let detail = responseText.slice(0, 500) || response.statusText;
        let code: string | undefined;
        let body: unknown;
        try {
          body = JSON.parse(responseText);
        } catch {
          body = null;
        }
        if (body !== null && typeof body === "object") {
          if ("detail" in body && typeof body.detail === "string") detail = body.detail;
          if ("code" in body && typeof body.code === "string") code = body.code;
        }
        throw new ButtondownError(
          response.status,
          detail.replaceAll(this.apiKey, "[REDACTED]"),
          code,
        );
      }

      if (response.status === 204) return undefined as T;
      return response.json();
    }

    throw new Error("Buttondown client made no request");
  }

  listEmails(
    params: { status?: EmailStatus[]; page?: number; ordering?: string } = {},
  ): Promise<EmailPage> {
    return this.request("GET", "/emails", { query: params });
  }

  getEmail(id: string): Promise<Email> {
    return this.request("GET", `/emails/${encodeURIComponent(id)}`);
  }

  getEmailAnalytics(id: string): Promise<Analytics> {
    return this.request("GET", `/emails/${encodeURIComponent(id)}/analytics`);
  }

  listSubscribers(
    params: { type?: SubscriberType; tag?: string; email_address?: string; page?: number } = {},
  ): Promise<SubscriberPage> {
    return this.request("GET", "/subscribers", { query: params });
  }

  getSubscriber(idOrEmail: string): Promise<Subscriber> {
    return this.request("GET", `/subscribers/${encodeURIComponent(idOrEmail)}`);
  }

  createEmail(input: Pick<EmailInput, "subject"> & Partial<EmailInput>): Promise<Email> {
    return this.request("POST", "/emails", { body: { ...input, status: "draft" } });
  }

  createSubscriber(input: SubscriberInput): Promise<Subscriber> {
    return this.request("POST", "/subscribers", { body: input });
  }
}
