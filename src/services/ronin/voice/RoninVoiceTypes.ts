/**
 * RONIN CORE v1.1 — Ronin Voice Architecture Types
 * Architecture and interface boundaries for Ronin's future local custom voice.
 * NO TTS ENGINE OR AUDIO SYNTHESIS IN THIS PHASE.
 */

export type RoninVoiceState =
  | 'idle'
  | 'greeting'
  | 'thinking'
  | 'talking'
  | 'recommending'
  | 'curious'
  | 'excited'
  | 'serious'
  | 'warning'
  | 'success'
  | 'error'
  | 'farewell';

/**
 * Persona delivery intent metadata describing Ronin's future acoustic identity.
 */
export interface RoninVoiceDeliveryProfile {
  tone: string;
  pacing: 'measured' | 'restrained' | 'dynamic' | 'urgent';
  energy: 'low' | 'moderate' | 'high';
  description: string;
}

export const RONIN_VOICE_PERSONALITY_PROFILES: Record<RoninVoiceState, RoninVoiceDeliveryProfile> = {
  idle: {
    tone: 'silent',
    pacing: 'measured',
    energy: 'low',
    description: 'Resting state. Ready for invocation.',
  },
  greeting: {
    tone: 'calm and welcoming',
    pacing: 'measured',
    energy: 'moderate',
    description: 'Deep, controlled greeting. Atmospheric and respectful.',
  },
  thinking: {
    tone: 'short and restrained',
    pacing: 'restrained',
    energy: 'low',
    description: 'Subtle acknowledgment. Never cartoonish or repetitive.',
  },
  talking: {
    tone: 'natural and controlled',
    pacing: 'measured',
    energy: 'moderate',
    description: 'Cinematic, textured, grounded in gravitas.',
  },
  recommending: {
    tone: 'confident and slightly energetic',
    pacing: 'dynamic',
    energy: 'moderate',
    description: 'Passionate about great storytelling and cinematic craftsmanship.',
  },
  curious: {
    tone: 'inquisitive and interested',
    pacing: 'measured',
    energy: 'moderate',
    description: 'Attentive, asking clarifying questions about tastes or moods.',
  },
  excited: {
    tone: 'higher energy without shouting',
    pacing: 'dynamic',
    energy: 'high',
    description: 'Enthusiastic discovery or thrilling plot progression, dignified.',
  },
  serious: {
    tone: 'deliberate and firm',
    pacing: 'restrained',
    energy: 'moderate',
    description: 'Intense or dramatic narratives, dark genres, and deep lore.',
  },
  warning: {
    tone: 'firm, clear, and direct',
    pacing: 'measured',
    energy: 'moderate',
    description: 'Advising user on explicit content, spoilers, or system warnings.',
  },
  success: {
    tone: 'brief, positive, and affirming',
    pacing: 'measured',
    energy: 'moderate',
    description: 'Confirmation of executed actions or found media.',
  },
  error: {
    tone: 'calm, reassuring, and steady',
    pacing: 'measured',
    energy: 'low',
    description: 'Network or provider failures reported with composure.',
  },
  farewell: {
    tone: 'calm and concise',
    pacing: 'measured',
    energy: 'low',
    description: 'Respectful parting words before session sleep.',
  },
};

export interface RoninVoiceRequest {
  text: string;
  state?: RoninVoiceState;
  interruptible?: boolean;
}

export interface RoninVoiceResult {
  success: boolean;
  state: RoninVoiceState;
  durationMs?: number;
  error?: string;
}

export interface IRoninVoiceAdapter {
  readonly id: string;
  readonly name: string;
  isAvailable(): boolean;
  speak(request: RoninVoiceRequest): Promise<RoninVoiceResult>;
  stop(): Promise<void>;
  pause?(): Promise<void>;
  resume?(): Promise<void>;
}
