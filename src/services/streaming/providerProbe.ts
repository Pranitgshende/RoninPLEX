import { smartFetch } from '../http';
import { dnsService } from '../dns';

export interface ProviderProbeResult {
  reachable: boolean;
  status?: number;
  latencyMs: number;
  reason?: string;
}

const probeCache = new Map<string, { result: ProviderProbeResult; timestamp: number }>();
const PROBE_CACHE_TTL_MS = 60_000; // 1 minute

export function clearProviderProbeCache(): void {
  probeCache.clear();
}

export function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export function validateProviderBaseUrl(raw: string): { valid: boolean; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false, error: 'Base URL cannot be empty.' };
  if (!trimmed.startsWith('https://')) return { valid: false, error: 'Only HTTPS URLs are permitted.' };
  try {
    const parsed = new URL(trimmed);
    if (!parsed.hostname || parsed.hostname === 'localhost') {
      return { valid: false, error: 'Must be a valid public domain.' };
    }
    return { valid: true };
  } catch {
    return { valid: false, error: 'Invalid URL format.' };
  }
}

/**
 * Probes whether a provider base URL is actually reachable (not DNS-blocked or TCP-reset).
 * Uses Rust DoH fetch when running in Tauri with DoH active, otherwise bounded no-cors HEAD.
 */
export async function probeProviderUrl(
  url: string,
  timeoutMs: number = 4500,
  bypassCache: boolean = false
): Promise<ProviderProbeResult> {
  const normalized = normalizeBaseUrl(url);
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { reachable: false, latencyMs: 0, reason: 'Offline' };
  }

  if (!bypassCache) {
    const cached = probeCache.get(normalized);
    if (cached && Date.now() - cached.timestamp < PROBE_CACHE_TTL_MS) {
      return cached.result;
    }
  }

  const started = Date.now();
  try {
    const useDoh = dnsService.isDohActive();
    const res = await smartFetch(
      normalized,
      useDoh
        ? { method: 'HEAD', cache: 'no-store' }
        : { method: 'HEAD', mode: 'no-cors', cache: 'no-store' },
      timeoutMs
    );
    const latencyMs = Date.now() - started;

    // In no-cors mode, status is 0 (opaque) — proves DNS + TCP + TLS succeeded.
    // With DoH mode, real HTTP status is returned: 2xx/3xx/401/403/405 indicate host is alive.
    const alive = res.status === 0 || (res.status > 0 && res.status < 500 && res.status !== 404);
    const result: ProviderProbeResult = alive
      ? { reachable: true, status: res.status || undefined, latencyMs }
      : { reachable: false, status: res.status, latencyMs, reason: `HTTP ${res.status}` };

    probeCache.set(normalized, { result, timestamp: Date.now() });
    return result;
  } catch (err) {
    const latencyMs = Date.now() - started;
    const message = err instanceof Error ? err.message : String(err);
    const isTimeout = (err instanceof Error && err.name === 'AbortError') || message.toLowerCase().includes('timed out');
    const result: ProviderProbeResult = {
      reachable: false,
      latencyMs,
      reason: isTimeout ? 'Timed out' : message || 'Connection reset / DNS failure',
    };
    probeCache.set(normalized, { result, timestamp: Date.now() });
    return result;
  }
}
