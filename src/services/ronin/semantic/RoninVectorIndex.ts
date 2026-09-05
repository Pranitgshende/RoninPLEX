/**
 * RONIN CORE v1.2 — Lightweight Local Vector Index
 * In-memory vector store with cosine similarity, deterministic ordering, and category filtering.
 * Self-contained, zero cloud dependencies, safe for desktop memory constraints.
 */

import {
  RoninEmbedding,
  RoninMemoryCategory,
  RoninMemoryRecord,
  RoninMemorySearchResult,
} from '../RoninTypes';

/**
 * Computes cosine similarity between two numeric vectors.
 * Returns a value in [-1, 1], with zero/empty safety.
 */
export function cosineSimilarity(a: RoninEmbedding, b: RoninEmbedding): number {
  if (!a || !b || a.length === 0 || b.length === 0 || a.length !== b.length) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    const valA = a[i];
    const valB = b[i];
    dot += valA * valB;
    normA += valA * valA;
    normB += valB * valB;
  }

  if (normA <= 0 || normB <= 0) {
    return 0;
  }

  const sim = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  return Math.max(-1, Math.min(1, sim));
}

export interface VectorSearchOptions {
  limit?: number;
  threshold?: number;
  category?: RoninMemoryCategory;
  categories?: RoninMemoryCategory[];
}

export class RoninVectorIndex {
  private records: Map<string, RoninMemoryRecord> = new Map();

  /**
   * Adds or updates a memory record in the index.
   */
  public add(record: RoninMemoryRecord): void {
    if (!record || !record.id) return;
    this.records.set(record.id, { ...record });
  }

  /**
   * Adds multiple records in bulk.
   */
  public addAll(records: RoninMemoryRecord[]): void {
    if (!Array.isArray(records)) return;
    for (const record of records) {
      this.add(record);
    }
  }

  /**
   * Retrieves a record by ID.
   */
  public get(id: string): RoninMemoryRecord | undefined {
    return this.records.get(id);
  }

  /**
   * Removes a record by ID.
   */
  public delete(id: string): boolean {
    return this.records.delete(id);
  }

  /**
   * Clears all records from the index.
   */
  public clear(): void {
    this.records.clear();
  }

  /**
   * Returns current count of indexed memories.
   */
  public size(): number {
    return this.records.size;
  }

  /**
   * Returns all stored records as an array.
   */
  public getAll(): RoninMemoryRecord[] {
    return Array.from(this.records.values());
  }

  /**
   * Searches the index by query embedding with deterministic tie-breaking.
   */
  public search(queryVector: RoninEmbedding, options: VectorSearchOptions = {}): RoninMemorySearchResult[] {
    if (!queryVector || queryVector.length === 0 || this.records.size === 0) {
      return [];
    }

    const limit = typeof options.limit === 'number' && options.limit > 0 ? options.limit : 5;
    const threshold = typeof options.threshold === 'number' ? options.threshold : -1;
    const categoryFilter = options.category;
    const categoriesFilter = options.categories ? new Set(options.categories) : null;

    const scored: RoninMemorySearchResult[] = [];

    for (const record of this.records.values()) {
      // Category filter check
      if (categoryFilter && record.category !== categoryFilter) {
        continue;
      }
      if (categoriesFilter && !categoriesFilter.has(record.category)) {
        continue;
      }

      // Embedding match check
      if (!record.embedding || record.embedding.length !== queryVector.length) {
        continue;
      }

      const similarity = cosineSimilarity(queryVector, record.embedding);
      if (similarity >= threshold) {
        scored.push({
          record: { ...record },
          similarity,
        });
      }
    }

    // Deterministic ranking: similarity DESC, then updatedAt DESC, then id ASC
    scored.sort((a, b) => {
      const simDiff = b.similarity - a.similarity;
      if (Math.abs(simDiff) > 1e-6) {
        return simDiff;
      }
      const timeDiff = b.record.updatedAt - a.record.updatedAt;
      if (timeDiff !== 0) {
        return timeDiff;
      }
      return a.record.id.localeCompare(b.record.id);
    });

    return scored.slice(0, limit);
  }

  /**
   * Serializes current records to JSON array string.
   */
  public serialize(): string {
    return JSON.stringify(Array.from(this.records.values()));
  }

  /**
   * Hydrates index from JSON string.
   */
  public deserialize(json: string): void {
    this.clear();
    if (!json || typeof json !== 'string') return;

    try {
      const parsed = JSON.parse(json);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && item.id && item.text) {
            this.add(item);
          }
        }
      }
    } catch (e) {
      console.warn('[RoninVectorIndex] Failed to deserialize records:', e);
    }
  }
}
