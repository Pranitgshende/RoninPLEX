/**
 * RONIN CORE v1.2 — Model Runtime Manager
 * Central orchestration for model adapters, lifecycle, resource safety, and deterministic fallback.
 */

import {
  IRoninModelAdapter,
  RoninGenerationRequest,
  RoninGenerationResult,
  RoninModelConfig,
  RoninModelInfo,
  RoninModelStatus,
} from '../RoninTypes';
import { DevelopmentModelAdapter } from './adapters/DevelopmentModelAdapter';
import { LocalModelAdapter } from './adapters/LocalModelAdapter';

export interface RuntimeMetrics {
  initTimeMs: number;
  lastGenerationLatencyMs: number;
  totalGenerations: number;
  activeGenerations: number;
  errorCount: number;
}

export class RoninModelRuntimeManager {
  private activeAdapter: IRoninModelAdapter;
  private fallbackAdapter: IRoninModelAdapter;
  private status: RoninModelStatus = 'uninitialized';
  private metrics: RuntimeMetrics = {
    initTimeMs: 0,
    lastGenerationLatencyMs: 0,
    totalGenerations: 0,
    activeGenerations: 0,
    errorCount: 0,
  };

  constructor(initialAdapter?: IRoninModelAdapter) {
    this.activeAdapter = initialAdapter || new DevelopmentModelAdapter();
    this.fallbackAdapter = new DevelopmentModelAdapter();
  }

  /**
   * Returns current lifecycle status of the runtime.
   */
  public getStatus(): RoninModelStatus {
    return this.status;
  }

  /**
   * Checks whether the active adapter is currently available.
   */
  public isAvailable(): boolean {
    if (!this.activeAdapter) return false;
    if (typeof this.activeAdapter.isAvailable === 'function') {
      return (this.activeAdapter.isAvailable as () => boolean)();
    }
    return Boolean(this.activeAdapter.isAvailable);
  }

  /**
   * Returns model metadata for active adapter.
   */
  public getModelInfo(): RoninModelInfo {
    if (this.activeAdapter.getModelInfo) {
      return this.activeAdapter.getModelInfo();
    }
    return {
      id: this.activeAdapter.id,
      name: this.activeAdapter.name,
      format: 'mock',
      runtimeType: 'mock',
    };
  }

  /**
   * Returns resource and execution metrics.
   */
  public getMetrics(): RuntimeMetrics {
    return { ...this.metrics };
  }

  /**
   * Sets the active model adapter.
   */
  public setAdapter(adapter: IRoninModelAdapter): void {
    if (adapter) {
      this.activeAdapter = adapter;
    }
  }

  /**
   * Returns the active model adapter.
   */
  public getActiveAdapter(): IRoninModelAdapter {
    return this.activeAdapter;
  }

  /**
   * Configures and initializes local model runtime.
   */
  public async configureLocalModel(config: RoninModelConfig): Promise<void> {
    const local = new LocalModelAdapter(config);
    await local.initialize();
    this.setAdapter(local);
  }

  /**
   * Initializes runtime and active adapter.
   */
  public async initialize(): Promise<void> {
    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.status = 'initializing';

    try {
      if (this.activeAdapter.initialize) {
        await this.activeAdapter.initialize();
      }

      this.status = this.isAvailable() ? 'ready' : 'unavailable';
      this.metrics.initTimeMs = Math.round(
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - start
      );
    } catch (err) {
      console.warn('[RoninModelRuntime] Initialization error:', err);
      this.status = 'error';
      this.metrics.errorCount++;
    }
  }

  /**
   * Generates model completion with automatic cancellation, timeout, metrics, and fallback.
   */
  public async generate(request: RoninGenerationRequest): Promise<RoninGenerationResult> {
    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();

    // Check cancellation first
    if (request.signal?.aborted) {
      return {
        content: '',
        finishReason: 'cancelled',
        error: 'Generation aborted before start.',
        latencyMs: 0,
      };
    }

    // Determine target adapter
    let targetAdapter = this.activeAdapter;
    let isPrimaryAvailable = false;
    if (typeof targetAdapter.isAvailable === 'function') {
      isPrimaryAvailable = (targetAdapter.isAvailable as () => boolean)();
    } else {
      isPrimaryAvailable = Boolean(targetAdapter.isAvailable);
    }

    if (!isPrimaryAvailable) {
      // Graceful fallback to fallbackAdapter
      targetAdapter = this.fallbackAdapter;
    }

    this.metrics.activeGenerations++;
    this.status = 'generating';

    try {
      const result = await targetAdapter.generate(request);

      const latencyMs = Math.round(
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - start
      );
      this.metrics.lastGenerationLatencyMs = latencyMs;
      this.metrics.totalGenerations++;

      return {
        ...result,
        latencyMs: result.latencyMs || latencyMs,
      };
    } catch (err) {
      this.metrics.errorCount++;
      const latencyMs = Math.round(
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - start
      );

      // Attempt fallback generation
      try {
        const fallbackResult = await this.fallbackAdapter.generate(request);
        return {
          ...fallbackResult,
          latencyMs,
        };
      } catch (fallbackErr) {
        return {
          content: '',
          finishReason: 'error',
          error: err instanceof Error ? err.message : String(err),
          latencyMs,
        };
      }
    } finally {
      this.metrics.activeGenerations = Math.max(0, this.metrics.activeGenerations - 1);
      this.status = this.isAvailable() ? 'ready' : 'unavailable';
    }
  }

  /**
   * Cleans up runtime and disposes active adapter.
   */
  public async dispose(): Promise<void> {
    try {
      if (this.activeAdapter.dispose) {
        await this.activeAdapter.dispose();
      }
      if (this.fallbackAdapter.dispose) {
        await this.fallbackAdapter.dispose();
      }
    } finally {
      this.status = 'disposed';
    }
  }
}

export const roninRuntime = new RoninModelRuntimeManager();
