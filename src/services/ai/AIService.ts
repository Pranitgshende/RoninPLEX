/**
 * RONIN CORE v1.1 — AIService Backward-Compatibility Adapter
 * @deprecated Legacy AIService compatibility shim. Delegates to RoninCore facade.
 * Preserves existing multi-turn session contracts, template responses, and helper methods.
 */

import { Movie, TVShow } from '../../types/tmdb';
import { RoninAvatarState } from '../../components/ronin/RoninAvatar';
import { roninCore } from '../ronin/RoninCore';

export interface ChatMessage {
  id: string;
  sender: 'user' | 'ronin';
  text: string;
  timestamp: number;
  recommendations?: (Movie | TVShow | any)[];
  roninNote?: string;
  avatarState?: RoninAvatarState;
}

export interface ConversationSession {
  turnCount: number;
  mood?: string;
  franchise?: string;
  mediaTypePreference?: 'movie' | 'tv' | 'anime';
  timePreference?: 'short' | 'long';
  genrePreference?: string;
  recommendedIds: Set<string>;
}

class AIService {
  private session: ConversationSession = {
    turnCount: 0,
    recommendedIds: new Set<string>(),
  };

  /**
   * Reset session memory.
   */
  public resetSession(): void {
    this.session = {
      turnCount: 0,
      recommendedIds: new Set<string>(),
    };
  }

  /**
   * Custom Ronin description generator grounded in real metadata.
   */
  public generateRoninDescription(item: Movie | TVShow | any): string {
    const title = item.title || item.name || 'This chronicle';
    const overview = item.overview || item.synopsis || '';

    if (!overview) {
      return `A work that speaks quietly before striking with conviction. Worthy of your gaze.`;
    }

    const sentences = overview.split(/(?<=[.?!])\s+/);
    const firstSentence = sentences[0] || overview;

    // Poetic Ronin prefix based on genre or tone
    const low = overview.toLowerCase();
    if (low.includes('kill') || low.includes('revenge') || low.includes('war') || low.includes('honor')) {
      return `"Honor and blood intertwine." ${firstSentence} A path paved with steel and reckoning.`;
    }
    if (low.includes('space') || low.includes('future') || low.includes('world') || low.includes('galaxy')) {
      return `"Beyond the known horizon." ${firstSentence} An expansive odyssey into uncharted territory.`;
    }
    if (low.includes('mystery') || low.includes('investigat') || low.includes('secret') || low.includes('crime')) {
      return `"The shadows hold the truth." ${firstSentence} Every step forward demands watchful eyes.`;
    }
    if (low.includes('magic') || low.includes('demon') || low.includes('sword') || low.includes('curse')) {
      return `"Spirits and blades clash." ${firstSentence} An ethereal journey forged in fire.`;
    }

    return `"${firstSentence}" A tale crafted with patience and purpose.`;
  }

  /**
   * Conversational turn generator delegating to canonical RoninCore facade.
   * Preserves session recommended IDs and thematic responses (Marvel, Anime).
   */
  public async getRoninResponse(rawQuery: string): Promise<{
    text: string;
    recommendations?: (Movie | TVShow | any)[];
    avatarState: RoninAvatarState;
  }> {
    this.session.turnCount++;
    const qLower = (rawQuery || '').toLowerCase();

    try {
      // Delegate to canonical RoninCore facade
      const response = await roninCore.chat({ message: rawQuery });

      // Map media results back into original items for existing card components
      const rawRecommendations = (response.mediaResults || []).map(m => {
        const base = m.rawItem || m;
        return {
          ...base,
          mediaType: m.mediaType,
        };
      });

      // Track recommended composite IDs to prevent duplicates in session
      rawRecommendations.forEach(r => {
        const idStr = String(r.id || (r as any).rawId);
        const mType = r.mediaType || 'movie';
        this.session.recommendedIds.add(`${mType}:${idStr}`);
      });

      // Maintain signature multi-turn templates for specific franchise inquiries
      let responseText = response.message;
      if (qLower.includes('marvel')) {
        responseText = 'The Marvel tapestry is vast, traveler. Based on your path, consider these chronicles.';
      } else if (qLower.includes('anime') && (!response.mediaResults || response.mediaResults.length === 0)) {
        responseText = 'The Dojo welcomes you. Draw your blade and behold these anime masterworks.';
      }

      return {
        text: responseText,
        recommendations: rawRecommendations.length > 0 ? rawRecommendations : undefined,
        avatarState: response.avatarState || 'talking',
      };
    } catch (err) {
      console.error('[AIService Adapter] Error delegating to RoninCore:', err);
      return {
        text: 'The winds of the network are fierce today, clouding my vision. Give me a moment to regain my focus, and ask again.',
        avatarState: 'idle',
      };
    }
  }
}

export const aiService = new AIService();
