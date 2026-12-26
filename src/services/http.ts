import { invoke } from '@tauri-apps/api/core';
import { dnsService, isTauriRuntime } from './dns';

interface DohFetchResponse {
  ok: boolean;
  status: number;
  status_text: string;
  body: string;
  content_type: string;
}

export interface SmartFetchResponse {
  ok: boolean;
  status: number;
  statusText: string;
  json: <T = any>() => Promise<T>;
  text: () => Promise<string>;
}

function normalizeHeaders(headers?: HeadersInit): Record<string, string> | undefined {
  if (!headers) return undefined;
  if (headers instanceof Headers) {
    const out: Record<string, string> = {};
    headers.forEach((v, k) => {
      out[k] = v;
    });
    return out;
  }
  if (Array.isArray(headers)) {
    return Object.fromEntries(headers);
  }
  return { ...headers };
}

/**
 * Unified HTTP helper:
 * - Routes HTTPS requests through the Rust RFC 8484 DoH resolver when running in Tauri with DoH enabled.
 * - Falls back cleanly to standard fetch() with AbortController timeout in browser dev or when DoH is off.
 */
export async function smartFetch(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = 7000
): Promise<SmartFetchResponse> {
  const canUseDoh =
    isTauriRuntime() &&
    dnsService.isDohActive() &&
    url.startsWith('https://') &&
    init.mode !== 'no-cors' &&
    (typeof init.body === 'string' || init.body === undefined || init.body === null);

  if (canUseDoh) {
    try {
      const res = await invoke<DohFetchResponse>('doh_fetch', {
        req: {
          url,
          method: (init.method || 'GET').toUpperCase(),
          headers: normalizeHeaders(init.headers),
          body: typeof init.body === 'string' ? init.body : undefined,
          timeout_ms: timeoutMs,
        },
      });
      return {
        ok: res.ok,
        status: res.status,
        statusText: res.status_text,
        json: async <T = any>() => JSON.parse(res.body) as T,
        text: async () => res.body,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.toLowerCase().includes('timed out')) {
        const timeoutErr = new Error(message);
        timeoutErr.name = 'AbortError';
        throw timeoutErr;
      }
      throw new Error(message);
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      json: <T = any>() => res.json() as Promise<T>,
      text: () => res.text(),
    };
  } finally {
    clearTimeout(timer);
  }
}
