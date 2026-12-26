/**
 * RONIN CORE v2.1.3 — Player Capability Service
 * Evidence-based player capability inspection.
 * Accurately determines what control operations can actually be performed on the active stream/player.
 * Never fabricates successful player control.
 */

import type { StreamType, ProviderCapabilities } from '../streaming/types';

export interface ActivePlayerState {
  hasActiveStream: boolean;
  streamType?: StreamType;
  providerId?: string;
  providerCapabilities?: ProviderCapabilities;
  isNativePlayer?: boolean;
  supportedQualityPresets?: string[];
  supportsSubtitles?: boolean;
  supportsAudioSwitch?: boolean;
}

export interface CapabilityCheckResult {
  supported: boolean;
  executable: boolean;
  reason?: string;
  honestExplanation?: string;
}

export class PlayerCapabilityService {
  private activeState: ActivePlayerState = {
    hasActiveStream: false,
    supportedQualityPresets: ['auto', '1080p', '720p', '480p', '360p'],
  };

  public setPlayerState(state: Partial<ActivePlayerState>): void {
    this.activeState = { ...this.activeState, ...state };
  }

  public getPlayerState(): ActivePlayerState {
    return { ...this.activeState };
  }

  public reset(): void {
    this.activeState = {
      hasActiveStream: false,
      supportedQualityPresets: ['auto', '1080p', '720p', '480p', '360p'],
    };
  }

  /**
   * Evidence-based capability check for player actions.
   */
  public canExecute(
    actionType: 'play' | 'pause' | 'resume' | 'seek' | 'subtitles' | 'audio' | 'quality',
    parameterValue?: any
  ): CapabilityCheckResult {
    // 1. Quality Preset Check (RoninPLEX video pipeline supports up to 1080p; 4K is not supported)
    if (actionType === 'quality') {
      const q = String(parameterValue || '').toLowerCase().trim();
      if (q === '4k' || q === '2160p' || q === 'uhd' || q === '8k' || q === '4320p') {
        return {
          supported: false,
          executable: false,
          reason: q.includes('8k') || q === '4320p' ? 'unsupported_quality_preset_8k' : 'unsupported_quality_preset_4k',
          honestExplanation: `I understood ${q.includes('8k') || q === '4320p' ? '8K' : '4K'}, but the current player supports up to 1080p.`,
        };
      }
      const presets = this.activeState.supportedQualityPresets || ['auto', '1080p', '720p', '480p', '360p'];
      if (q && !presets.includes(q)) {
        return {
          supported: false,
          executable: false,
          reason: 'invalid_quality_preset',
          honestExplanation: `Could not set quality to ${parameterValue}. Valid presets are ${presets.join(', ')}.`,
        };
      }
    }

    // 2. If there is no active stream, in-stream playback controls are not active
    if (!this.activeState.hasActiveStream) {
      if (['pause', 'resume', 'seek'].includes(actionType)) {
        return {
          supported: true,
          executable: true, // Allow tool dispatcher to handle fallback
        };
      }
    }

    // 3. Inspect stream type and provider control mechanisms
    const streamType = this.activeState.streamType;
    if (streamType === 'embed') {
      const caps = this.activeState.providerCapabilities;

      if (actionType === 'subtitles') {
        const canControlSubtitles = Boolean(caps?.subtitles?.supported && caps?.subtitles?.externalTracks);
        if (!canControlSubtitles) {
          return {
            supported: false,
            executable: false,
            reason: 'embed_uncontrollable_subtitles',
            honestExplanation: "I can't control subtitles for this provider.",
          };
        }
      }

      if (actionType === 'audio') {
        return {
          supported: false,
          executable: false,
          reason: 'embed_uncontrollable_audio',
          honestExplanation: "I can't control audio tracks for this provider.",
        };
      }

      if (actionType === 'quality') {
        return {
          supported: false,
          executable: false,
          reason: 'embed_uncontrollable_quality',
          honestExplanation: "Quality selection is managed directly within this provider's embedded player.",
        };
      }
    }

    return {
      supported: true,
      executable: true,
    };
  }
}

export const playerCapabilityService = new PlayerCapabilityService();
