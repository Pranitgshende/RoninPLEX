/**
 * RONIN CORE v1.2 — Local Embedding Adapter
 * Production-ready integration seam for local embedding runtimes (e.g. sidecar process or ONNX/GGUF).
 *
 * ARCHITECTURAL NOTICE:
 * This adapter forms the real local embedding runtime boundary.
 * In accordance with Phase 3 rules, no heavy model weights are bundled in the repository.
 * When no local model binary/weights are provided, it reports unavailable, enabling
 * seamless fallback without destabilizing RoninPLEX.
 */

import { IRoninEmbeddingAdapter, RoninEmbedding } from '../../RoninTypes';

export interface LocalEmbeddingConfig {
  modelPath?: string;
  dimension?: number;
  runtimeEndpoint?: string;
  batchSize?: number;
}

export class LocalEmbeddingAdapter implements IRoninEmbeddingAdapter {
  public readonly id = 'local-embedding-runtime';
  public readonly name = 'Ronin Local Embedding Runtime';
  public readonly dimension: number;

  private config: LocalEmbeddingConfig;
  private available: boolean = false;
  private initialized: boolean = false;

  constructor(config: LocalEmbeddingConfig = {}) {
    this.config = config;
    this.dimension = config.dimension || 384;
  }

  public get isAvailable(): boolean {
    return this.available && this.initialized;
  }

  public async initialize(): Promise<void> {
    // Audit for local model presence (model file path or local runtime endpoint)
    const hasLocalWeights = Boolean(this.config.modelPath);
    const hasLocalEndpoint = Boolean(this.config.runtimeEndpoint);

    if (!hasLocalWeights && !hasLocalEndpoint) {
      // Clean boundary: No model weights installed on host machine
      this.available = false;
      this.initialized = true;
      return;
    }

    try {
      if (hasLocalEndpoint) {
        // Ping local endpoint if configured
        const res = await fetch(`${this.config.runtimeEndpoint}/health`, { method: 'GET' });
        this.available = res.ok;
      } else {
        // Configured local file path
        this.available = true;
      }
    } catch {
      this.available = false;
    }

    this.initialized = true;
  }

  public async embed(text: string): Promise<RoninEmbedding> {
    if (!this.isAvailable) {
      throw new Error(
        '[LocalEmbeddingAdapter] Local embedding runtime is unavailable. Ensure local model weights are installed.'
      );
    }

    if (this.config.runtimeEndpoint) {
      const res = await fetch(`${this.config.runtimeEndpoint}/embed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });

      if (!res.ok) {
        throw new Error(`[LocalEmbeddingAdapter] Inference failed with status ${res.status}`);
      }

      const data = await res.json();
      return data.embedding;
    }

    throw new Error('[LocalEmbeddingAdapter] Direct in-process execution requires local runtime engine.');
  }

  public async embedBatch(texts: string[]): Promise<RoninEmbedding[]> {
    if (!this.isAvailable) {
      throw new Error(
        '[LocalEmbeddingAdapter] Local embedding runtime is unavailable. Ensure local model weights are installed.'
      );
    }
    return Promise.all(texts.map(t => this.embed(t)));
  }

  public async dispose(): Promise<void> {
    this.available = false;
    this.initialized = false;
  }
}
