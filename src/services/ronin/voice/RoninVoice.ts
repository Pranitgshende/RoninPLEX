/**
 * RONIN CORE v1.1 — Ronin Voice Manager
 * Pluggable voice subsystem manager for RoninPLEX.
 * NO AUDIO SYNTHESIS IS PERFORMED IN THIS PHASE.
 */

import {
  IRoninVoiceAdapter,
  RoninVoiceRequest,
  RoninVoiceResult,
  RoninVoiceState,
} from './RoninVoiceTypes';
import { DevelopmentVoiceAdapter } from './adapters/DevelopmentVoiceAdapter';

export class RoninVoiceService {
  private adapter: IRoninVoiceAdapter = new DevelopmentVoiceAdapter();
  private enabled: boolean = false; // Voice disabled by default in Phase 2

  public isAvailable(): boolean {
    return this.adapter ? this.adapter.isAvailable() : false;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(val: boolean): void {
    this.enabled = val;
  }

  public setAdapter(adapter: IRoninVoiceAdapter): void {
    if (adapter) {
      this.adapter = adapter;
    }
  }

  public getAdapter(): IRoninVoiceAdapter {
    return this.adapter;
  }

  /**
   * Dispatches a speech request to the active adapter.
   * NEVER throws — always returns structured RoninVoiceResult.
   */
  public async speak(request: RoninVoiceRequest): Promise<RoninVoiceResult> {
    if (!this.enabled || !this.adapter || !this.adapter.isAvailable()) {
      return {
        success: false,
        state: 'idle',
        error: 'Voice subsystem is currently disabled or unavailable.',
      };
    }

    try {
      return await this.adapter.speak(request);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      console.warn('[RoninVoice] Adapter speak error:', errorMsg);
      return {
        success: false,
        state: 'error',
        error: errorMsg,
      };
    }
  }

  /**
   * Halts active speech.
   */
  public async stop(): Promise<void> {
    try {
      if (this.adapter) {
        await this.adapter.stop();
      }
    } catch (err) {
      console.warn('[RoninVoice] Adapter stop error:', err);
    }
  }
}

export const roninVoice = new RoninVoiceService();
