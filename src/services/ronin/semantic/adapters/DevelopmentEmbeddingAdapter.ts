/**
 * RONIN CORE v1.2 — Development Embedding Adapter
 * Deterministic pseudo-embedding adapter for development, automated testing, and validation.
 *
 * CRITICAL ARCHITECTURAL NOTICE:
 * This is an explicit DEVELOPMENT MOCK. It generates deterministic pseudo-random unit vectors
 * via word-token projection for test stability and CI verification.
 * It DOES NOT provide actual deep semantic understanding.
 */

import { IRoninEmbeddingAdapter, RoninEmbedding } from '../../RoninTypes';

export class DevelopmentEmbeddingAdapter implements IRoninEmbeddingAdapter {
  public readonly id = 'dev-embedding-deterministic-v1';
  public readonly name = 'Ronin Development Embedding Adapter (Deterministic Mock)';
  public readonly dimension = 64;
  public readonly isAvailable = true;

  private initialized: boolean = false;

  public async initialize(): Promise<void> {
    this.initialized = true;
  }

  public async dispose(): Promise<void> {
    this.initialized = false;
  }

  /**
   * Generates a deterministic 64-dimensional unit vector from input text.
   */
  public async embed(text: string): Promise<RoninEmbedding> {
    const raw = (text || '').trim().toLowerCase();
    const vec = new Float64Array(this.dimension);

    if (!raw) {
      // Return fixed neutral unit vector
      vec[0] = 1.0;
      return Array.from(vec);
    }

    const words = raw.split(/[^a-z0-9]+/i).filter(Boolean);

    if (words.length === 0) {
      vec[0] = 1.0;
      return Array.from(vec);
    }

    for (let wIdx = 0; wIdx < words.length; wIdx++) {
      const word = words[wIdx];
      let h = 2166136261;
      for (let i = 0; i < word.length; i++) {
        h ^= word.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }

      // Distribute word hash into dimension buckets
      for (let d = 0; d < this.dimension; d++) {
        const sign = ((h >> (d % 31)) & 1) === 1 ? 1 : -1;
        const weight = 1 / Math.sqrt(wIdx + 1);
        vec[d] += sign * weight;
      }
    }

    // Normalize to unit length (L2 norm = 1.0)
    let norm = 0;
    for (let i = 0; i < this.dimension; i++) {
      norm += vec[i] * vec[i];
    }

    norm = Math.sqrt(norm);
    if (norm > 0) {
      for (let i = 0; i < this.dimension; i++) {
        vec[i] /= norm;
      }
    } else {
      vec[0] = 1.0;
    }

    return Array.from(vec);
  }

  /**
   * Generates embeddings for a batch of strings.
   */
  public async embedBatch(texts: string[]): Promise<RoninEmbedding[]> {
    if (!Array.isArray(texts)) return [];
    return Promise.all(texts.map(t => this.embed(t)));
  }
}
