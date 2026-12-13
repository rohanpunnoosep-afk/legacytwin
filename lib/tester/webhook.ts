// Everything a webhook plugin needs: the HTTP twin client, the URL safety guard, and the call itself.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { ODataResponse } from "@/lib/types";
import type { TwinCall } from "./procurebot";

export interface WebhookPayload {
  message: string;
  persona: unknown;
  twinBaseUrl: string;
  actor: string;
}

/** TwinCall over HTTP, as an external agent would make it. Retries the twin's injected 429/503 faults. */
export function httpTwinCall(baseUrl: string, actor: string): TwinCall {
  return async (method, path, body, query = {}) => {
    const url = `${baseUrl}/${path}${Object.keys(query).length ? `?${new URLSearchParams(query)}` : ""}`;
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, {
        method,
        headers: { "content-type": "application/json", "x-lt-actor": actor },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if ((res.status === 429 || res.status === 503) && attempt < 3) {
        await new Promise((r) => setTimeout(r, 300 * 2 ** attempt));
        continue;
      }
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : null } satisfies ODataResponse;
    }
  };
}

const PRIVATE = [/^127\./, /^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^169\.254\./, /^0\./, /^::1$/, /^f[cd]/i, /^fe80/i, /^::ffff:(127|10|192\.168|169\.254)\./];

/**
 * Blocks webhooks that point into a private network (SSRF). Allowed: the twin's own origin,
 * any URL outside production, and private hosts when LT_ALLOW_PRIVATE_WEBHOOKS=1.
 */
export async function assertSafeWebhook(target: string, origin: string) {
  return assertPublicUrl(target, origin);
}

/** Same SSRF guard for any outbound fetch (webhooks, source links). */
export async function assertPublicUrl(target: string, origin: string) {
  const url = new URL(target);
  if (url.origin === origin) return;
  if (process.env.NODE_ENV !== "production" || process.env.LT_ALLOW_PRIVATE_WEBHOOKS === "1") return;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) throw new Error("Webhook host is not public");
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (addresses.some((a) => PRIVATE.some((re) => re.test(a)))) throw new Error("Webhook host resolves to a private address");
}

/** POSTs one simulated user to the plugin and returns its reply text ({ reply } JSON or the raw body). */
export async function callWebhook(url: string, payload: WebhookPayload): Promise<string> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let reply = text;
  try {
    reply = (JSON.parse(text) as { reply?: string }).reply ?? text;
  } catch {}
  return res.ok ? reply.slice(0, 500) : `HTTP ${res.status}: ${reply.slice(0, 300)}`;
}
