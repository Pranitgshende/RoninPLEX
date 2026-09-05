/**
 * RONIN CORE v1.2 — Local Inference Sidecar Service Client
 *
 * Provides typed, loopback-only client communication with the local Ronin inference sidecar.
 *
 * ARCHITECTURAL MANDATES:
 * - Communicates strictly with loopback (127.0.0.1:4174).
 * - Non-blocking: Application startup NEVER waits on sidecar or model loading.
 * - Enforces single active generation cancellation and strict timeouts.
 * - Handles offline / missing model states cleanly without throwing.
 */

import {
  RoninGenerationRequest,
  RoninGenerationResult,
  RoninModelInfo,
} from '../RoninTypes';

export interface InferenceHealthResponse {
  isRunning: boolean;
  hasModel: boolean;
  status: 'ok' | 'no_model' | 'loading' | 'offline' | 'error';
  activeModel?: RoninModelInfo | null;
  productionTarget?: string;
  uptimeSeconds?: number;
}

export class RoninLocalInferenceService {
  private baseUrl: string;

  constructor(baseUrl: string = 'http://127.0.0.1:4174') {
    this.baseUrl = baseUrl;
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  public setBaseUrl(url: string): void {
    this.baseUrl = url;
  }

  /**
   * Fast health probe to verify if sidecar is running and whether model weights are loaded.
   * Uses short timeout to prevent blocking.
   */
  public async checkHealth(timeoutMs: number = 1000): Promise<InferenceHealthResponse> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(`${this.baseUrl}/health`, {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        return {
          isRunning: true,
          hasModel: false,
          status: 'error',
        };
      }

      const data = await res.json();
      return {
        isRunning: true,
        hasModel: data.status === 'ok',
        status: data.status,
        activeModel: data.activeModel,
        productionTarget: data.productionTarget || '300M',
        uptimeSeconds: data.uptimeSeconds,
      };
    } catch {
      clearTimeout(timeoutId);
      return {
        isRunning: false,
        hasModel: false,
        status: 'offline',
      };
    }
  }

  /**
   * Executes generation against the local sidecar.
   */
  public async generate(request: RoninGenerationRequest): Promise<RoninGenerationResult> {
    const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

    // Check pre-aborted signal
    if (request.signal?.aborted) {
      return {
        content: '',
        finishReason: 'cancelled',
        error: 'Generation cancelled by user before dispatch.',
        latencyMs: 0,
      };
    }

    const controller = new AbortController();

    // Link user cancellation signal
    const onUserAbort = () => controller.abort();
    if (request.signal) {
      request.signal.addEventListener('abort', onUserAbort, { once: true });
    }

    // Link timeout
    let timeoutId: any = null;
    const timeoutMs = request.timeoutMs || 30000;
    if (timeoutMs > 0) {
      timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    }

    try {
      const messages = request.messages || [];
      const userMessage = [...messages].reverse().find(m => m.role === 'user')?.content || '';

      const res = await fetch(`${this.baseUrl}/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          prompt: userMessage,
          messages,
          systemPrompt: request.systemPrompt,
          temperature: request.temperature ?? 0.7,
          maxTokens: request.maxTokens ?? 512,
          timeoutMs,
        }),
        signal: controller.signal,
      });

      if (timeoutId) clearTimeout(timeoutId);
      if (request.signal) {
        request.signal.removeEventListener('abort', onUserAbort);
      }

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        const isCancelled = controller.signal.aborted || res.status === 499;
        return {
          content: '',
          finishReason: isCancelled ? 'cancelled' : 'error',
          error: errorData.error || `Local inference failed with HTTP ${res.status}`,
          latencyMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startTime),
        };
      }

      const data = await res.json();
      const latencyMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startTime);

      return {
        content: data.content || '',
        toolCalls: data.toolCalls,
        finishReason: data.finishReason || 'stop',
        latencyMs: data.latencyMs || latencyMs,
        modelId: data.modelId,
        tokenUsage: data.tokenUsage,
      };
    } catch (err) {
      if (timeoutId) clearTimeout(timeoutId);
      if (request.signal) {
        request.signal.removeEventListener('abort', onUserAbort);
      }

      const isAborted = controller.signal.aborted || (request.signal && request.signal.aborted);
      const latencyMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startTime);

      return {
        content: '',
        finishReason: isAborted ? 'cancelled' : 'error',
        error: isAborted ? 'Generation cancelled via AbortSignal or timeout.' : (err instanceof Error ? err.message : String(err)),
        latencyMs,
      };
    }
  }

  /**
   * Aborts active generation running on the sidecar.
   */
  public async abortActiveGeneration(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/abort`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  /**
   * Requests clean sidecar shutdown.
   */
  public async shutdown(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/shutdown`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}

export const roninLocalInferenceService = new RoninLocalInferenceService();
