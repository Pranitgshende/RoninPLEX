/**
 * RONIN CORE v1.2 — Development Model Adapter
 * Deterministic, non-neural test adapter simulating model lifecycle, cancellation, timeouts, and tools.
 *
 * CRITICAL ARCHITECTURAL NOTICE:
 * This is an explicit DEVELOPMENT MOCK for testing and CI validation.
 * It DOES NOT use a neural network or LLM weights.
 */

import {
  IRoninModelAdapter,
  RoninGenerationRequest,
  RoninGenerationResult,
  RoninModelInfo,
  RoninModelStatus,
  RoninToolCall,
} from '../../RoninTypes';

export class DevelopmentModelAdapter implements IRoninModelAdapter {
  public readonly id = 'dev-model-mock-v1.2';
  public readonly name = 'Ronin Development Model Adapter (Mock)';

  private _status: RoninModelStatus = 'ready';
  private _isDisposed: boolean = false;

  public get status(): RoninModelStatus {
    return this._status;
  }

  public get isAvailable(): boolean {
    return !this._isDisposed && (this._status === 'ready' || this._status === 'generating');
  }

  public getModelInfo(): RoninModelInfo {
    return {
      id: this.id,
      name: this.name,
      format: 'mock',
      runtimeType: 'mock',
      contextSize: 4096,
      estimatedMemoryRequirementMb: 12,
      capabilities: {
        chat: true,
        tools: true,
        streaming: false,
      },
    };
  }

  public async initialize(): Promise<void> {
    this._status = 'initializing';
    this._isDisposed = false;
    // Simulate short microtask initialization
    await new Promise(resolve => setTimeout(resolve, 10));
    this._status = 'ready';
  }

  public async dispose(): Promise<void> {
    this._status = 'disposed';
    this._isDisposed = true;
  }

  /**
   * Generates a predictable development response with cancellation and timeout support.
   */
  public async generate(request: RoninGenerationRequest): Promise<RoninGenerationResult> {
    const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

    if (this._isDisposed) {
      return {
        content: '',
        finishReason: 'error',
        error: '[DevelopmentModelAdapter] Adapter has been disposed.',
        latencyMs: 0,
      };
    }

    // Check pre-aborted signal
    if (request.signal?.aborted) {
      return {
        content: '',
        finishReason: 'cancelled',
        error: 'Generation cancelled by user.',
        latencyMs: 0,
      };
    }

    this._status = 'generating';

    // Build internal execution promise
    const executionPromise = new Promise<RoninGenerationResult>((resolve) => {
      // Setup cancellation listener
      const onAbort = () => {
        this._status = 'ready';
        resolve({
          content: '',
          finishReason: 'cancelled',
          error: 'Generation cancelled via AbortSignal.',
          latencyMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startTime),
        });
      };

      if (request.signal) {
        request.signal.addEventListener('abort', onAbort, { once: true });
      }

      // Small async tick to yield to event loop
      setTimeout(() => {
        if (request.signal?.aborted) return;

        const messages = request.messages || [];
        const lastUserMsg = [...messages].reverse().find(m => m.role === 'user')?.content || '';
        const low = lastUserMsg.toLowerCase();

        const toolCalls: RoninToolCall[] = [];

        // Check for test tool generation scenarios
        if (low.includes('test_tool_call') || low.includes('execute tool search')) {
          toolCalls.push({
            id: `tc_dev_${Date.now()}`,
            name: 'search_media',
            args: { query: 'Akira', mediaType: 'anime' },
          });
        } else if (low.includes('test_invalid_tool')) {
          toolCalls.push({
            id: `tc_invalid_${Date.now()}`,
            name: 'arbitrary_exec_tool' as any,
            args: { cmd: 'rm -rf' },
          });
        }

        const endTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const latencyMs = Math.round(endTime - startTime);

        this._status = 'ready';

        resolve({
          content: `[Dev Mock] Processed "${lastUserMsg}" through Ronin Development Adapter.`,
          toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
          finishReason: toolCalls.length > 0 ? 'tool_calls' : 'stop',
          latencyMs,
          modelId: this.id,
          tokenUsage: {
            prompt: Math.ceil(lastUserMsg.length / 4),
            completion: 16,
            total: Math.ceil(lastUserMsg.length / 4) + 16,
          },
        });
      }, 15);
    });

    // Enforce timeout if requested
    if (typeof request.timeoutMs === 'number' && request.timeoutMs > 0) {
      const timeoutPromise = new Promise<RoninGenerationResult>((resolve) => {
        setTimeout(() => {
          this._status = 'ready';
          resolve({
            content: '',
            finishReason: 'timeout',
            error: `Generation timed out after ${request.timeoutMs}ms.`,
            latencyMs: request.timeoutMs,
          });
        }, request.timeoutMs);
      });

      return Promise.race([executionPromise, timeoutPromise]);
    }

    return executionPromise;
  }
}
