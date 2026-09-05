/**
 * RONIN CORE v1.2 — Semantic Memory Subsystem
 * Local-first vector storage and semantic retrieval with strict privacy & ingestion boundaries.
 * Coordinates lightweight local vector indexing, persistence via storage.ts, and embedding adapters.
 */

import { storage } from '../../storage';
import {
  IRoninEmbeddingAdapter,
  RoninEmbedding,
  RoninMemoryCategory,
  RoninMemoryRecord,
  RoninMemorySearchResult,
  RoninSemanticIndexStats,
  RoninSemanticMemoryQuery,
} from '../RoninTypes';
import { RoninVectorIndex } from './RoninVectorIndex';
import { DevelopmentEmbeddingAdapter } from './adapters/DevelopmentEmbeddingAdapter';

const ALLOWED_CATEGORIES: Set<RoninMemoryCategory> = new Set([
  'user_preference',
  'recommendation_preference',
  'correction',
  'conversation',
  'journey_preference',
]);

const MAX_RECORDS_CAP = 500;

export class RoninSemanticMemoryService {
  private index: RoninVectorIndex = new RoninVectorIndex();
  private embeddingAdapter: IRoninEmbeddingAdapter = new DevelopmentEmbeddingAdapter();
  private initialized: boolean = false;
  private lastUpdated: number = Date.now();

  constructor() {
    this.hydrateFromStorage();
  }

  /**
   * Hydrates memory records from local storage.
   */
  private hydrateFromStorage(): void {
    try {
      const records = storage.getSemanticMemories<RoninMemoryRecord>();
      if (Array.isArray(records) && records.length > 0) {
        this.index.addAll(records);
        this.lastUpdated = Date.now();
      }
    } catch (e) {
      console.warn('[RoninSemanticMemory] Failed to hydrate semantic memory from storage:', e);
    }
  }

  /**
   * Persists current records to local storage.
   */
  private persist(): void {
    try {
      storage.saveSemanticMemories(this.index.getAll());
      this.lastUpdated = Date.now();
    } catch (e) {
      console.warn('[RoninSemanticMemory] Failed to persist semantic memory:', e);
    }
  }

  /**
   * Initializes the semantic memory subsystem and active embedding adapter.
   */
  public async initialize(): Promise<void> {
    if (this.initialized) return;
    try {
      await this.embeddingAdapter.initialize();
      this.initialized = true;
    } catch (e) {
      console.warn('[RoninSemanticMemory] Embedding adapter initialization error:', e);
      this.initialized = true; // Still allow memory service to exist in fallback
    }
  }

  /**
   * Plugs in a custom or local embedding adapter.
   */
  public setEmbeddingAdapter(adapter: IRoninEmbeddingAdapter): void {
    if (adapter) {
      this.embeddingAdapter = adapter;
    }
  }

  /**
   * Returns the active embedding adapter.
   */
  public getEmbeddingAdapter(): IRoninEmbeddingAdapter {
    return this.embeddingAdapter;
  }

  /**
   * Generates embedding for raw text using active adapter.
   */
  public async embed(text: string): Promise<RoninEmbedding> {
    return this.embeddingAdapter.embed(text);
  }

  /**
   * Ingests a new semantic memory with strict category validation.
   * Rejects automatic ingestion of arbitrary playback/search history.
   */
  public async store(
    text: string,
    category: RoninMemoryCategory,
    metadata?: Record<string, unknown>,
    source: 'user_explicit' | 'ronin_core' | 'system' = 'user_explicit'
  ): Promise<RoninMemoryRecord> {
    const cleanText = (text || '').trim();
    if (!cleanText) {
      throw new Error('[RoninSemanticMemory] Memory text cannot be empty.');
    }

    if (!ALLOWED_CATEGORIES.has(category)) {
      throw new Error(
        `[RoninSemanticMemory] Ingestion category "${category}" is prohibited. Permitted categories: ${Array.from(
          ALLOWED_CATEGORIES
        ).join(', ')}`
      );
    }

    // Check for existing identical record in same category
    const existing = this.index
      .getAll()
      .find(r => r.category === category && r.text.toLowerCase() === cleanText.toLowerCase());

    const now = Date.now();

    if (existing) {
      existing.updatedAt = now;
      if (metadata) {
        existing.metadata = { ...existing.metadata, ...metadata };
      }
      this.persist();
      return existing;
    }

    // Enforce memory bounds
    if (this.index.size() >= MAX_RECORDS_CAP) {
      const all = this.index.getAll();
      all.sort((a, b) => a.updatedAt - b.updatedAt);
      const oldest = all[0];
      if (oldest) {
        this.index.delete(oldest.id);
      }
    }

    // Generate embedding
    const embedding = await this.embeddingAdapter.embed(cleanText);

    const record: RoninMemoryRecord = {
      id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      text: cleanText,
      embedding,
      createdAt: now,
      updatedAt: now,
      source,
      category,
      metadata,
    };

    this.index.add(record);
    this.persist();
    return record;
  }

  /**
   * Retrieves relevant memories matching query text using cosine similarity.
   */
  public async search(query: RoninSemanticMemoryQuery): Promise<RoninMemorySearchResult[]> {
    if (!query || !query.text || !query.text.trim() || this.index.size() === 0) {
      return [];
    }

    try {
      const queryEmbedding = await this.embeddingAdapter.embed(query.text);
      return this.index.search(queryEmbedding, {
        limit: query.limit,
        threshold: query.threshold,
        category: query.category,
        categories: query.categories,
      });
    } catch (e) {
      console.warn('[RoninSemanticMemory] Search error, returning empty result:', e);
      return [];
    }
  }

  /**
   * Retrieves a single record by ID.
   */
  public get(id: string): RoninMemoryRecord | undefined {
    return this.index.get(id);
  }

  /**
   * Deletes a memory by ID.
   */
  public delete(id: string): boolean {
    const deleted = this.index.delete(id);
    if (deleted) {
      this.persist();
    }
    return deleted;
  }

  /**
   * Clears all stored semantic memories.
   */
  public clear(): void {
    this.index.clear();
    storage.clearSemanticMemories();
    this.lastUpdated = Date.now();
  }

  /**
   * Returns all memory records.
   */
  public getAll(): RoninMemoryRecord[] {
    return this.index.getAll();
  }

  /**
   * Returns index statistics.
   */
  public getStats(): RoninSemanticIndexStats {
    const records = this.index.getAll();
    const categories: Record<RoninMemoryCategory, number> = {
      user_preference: 0,
      recommendation_preference: 0,
      correction: 0,
      conversation: 0,
      journey_preference: 0,
    };

    for (const r of records) {
      if (categories[r.category] !== undefined) {
        categories[r.category]++;
      }
    }

    return {
      recordCount: records.length,
      dimension: this.embeddingAdapter.dimension,
      categories,
      lastUpdated: this.lastUpdated,
    };
  }
}

export const roninSemanticMemory = new RoninSemanticMemoryService();
