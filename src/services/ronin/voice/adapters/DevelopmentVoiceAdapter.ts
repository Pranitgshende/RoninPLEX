/**
 * RONIN CORE v1.1 — Development Voice Adapter
 * Non-audio stub adapter for development, automated testing, and validation.
 * STRICTLY GENERATES ZERO AUDIO.
 */

import {
  IRoninVoiceAdapter,
  RoninVoiceRequest,
  RoninVoiceResult,
  RoninVoiceState,
} from '../RoninVoiceTypes';

export class DevelopmentVoiceAdapter implements IRoninVoiceAdapter {
  public readonly id = 'dev-voice-stub';
  public readonly name = 'Ronin Voice Development Stub v1.1';

  private currentState: RoninVoiceState = 'idle';
  private isSpeaking: boolean = false;
  private lastRequest: RoninVoiceRequest | null = null;

  public isAvailable(): boolean {
    return true;
  }

  public getCurrentState(): RoninVoiceState {
    return this.currentState;
  }

  public getLastRequest(): RoninVoiceRequest | null {
    return this.lastRequest;
  }

  public async speak(request: RoninVoiceRequest): Promise<RoninVoiceResult> {
    if (!request || !request.text || !request.text.trim()) {
      return {
        success: false,
        state: 'error',
        error: 'Empty voice request text.',
      };
    }

    this.lastRequest = request;
    this.currentState = request.state || 'talking';
    this.isSpeaking = true;

    // Simulated speech calculation: ~15ms per character or 50ms min
    const estimatedDuration = Math.min(Math.max(request.text.length * 15, 50), 3000);

    // Development logging for inspection without audio hardware
    if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'development') {
      console.log(`[RoninVoiceDevStub] State: "${this.currentState}" | Text: "${request.text.slice(0, 60)}..."`);
    }

    this.isSpeaking = false;
    const finalState = this.currentState;
    this.currentState = 'idle';

    return {
      success: true,
      state: finalState,
      durationMs: estimatedDuration,
    };
  }

  public async stop(): Promise<void> {
    this.isSpeaking = false;
    this.currentState = 'idle';
  }

  public async pause(): Promise<void> {
    this.isSpeaking = false;
  }

  public async resume(): Promise<void> {
    if (this.lastRequest) {
      this.isSpeaking = true;
    }
  }
}
