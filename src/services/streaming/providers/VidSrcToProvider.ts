import { StreamingProvider } from '../StreamingProvider';
import { StreamingMovie, StreamingTVShow, StreamingEpisode, EmbedPolicy, ProviderCapabilities, ProviderState } from '../types';
import { normalizeBaseUrl, probeProviderUrl } from '../providerProbe';

export class VidSrcToProvider implements StreamingProvider {
  private readonly id = 'vidsrc-to';
  private readonly name = 'VidSrc (vidsrc.to)';
  private readonly defaultBaseUrl = 'https://vidsrc.to';
  private baseUrlOverride: string | null = null;
  private state: ProviderState = 'healthy';

  private get baseUrl(): string {
    return this.baseUrlOverride ? normalizeBaseUrl(this.baseUrlOverride) : this.defaultBaseUrl;
  }

  getDefaultBaseUrl(): string {
    return this.defaultBaseUrl;
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  setBaseUrlOverride(url?: string | null): void {
    this.baseUrlOverride = url && url.trim() ? normalizeBaseUrl(url) : null;
  }

  getName(): string {
    return this.name;
  }

  getId(): string {
    return this.id;
  }

  getState(): ProviderState {
    return this.state;
  }

  isVerified(): boolean {
    return true;
  }

  getCapabilities(): ProviderCapabilities {
    return {
      playback: {
        embed: true,
        directStream: false,
      },
      content: {
        movie: true,
        tv: true,
        anime: false,
      },
      subtitles: {
        supported: false,
      },
      download: {
        supported: false,
        requiresResolver: false,
        directDownload: false,
        resumable: false,
      },
    };
  }

  getEmbedPolicy(): EmbedPolicy {
    return {
      // vidsrc.to embeds vsembed.ru which runs sbx.js (anti-sandbox detection).
      // Omitting the sandbox attribute allows the legitimate streaming player to initialize
      // while top-level navigation is securely prevented by Tauri's native navigation guard.
      sandbox: null,
      allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture',
      referrerPolicy: 'origin',
    };
  }

  async testConnection(): Promise<boolean> {
    const probe = await probeProviderUrl(this.baseUrl, 4500);
    return probe.reachable;
  }

  async getMovie(tmdbId: number): Promise<StreamingMovie | null> {
    if (!tmdbId || isNaN(tmdbId)) return null;

    const streamUrl = `${this.baseUrl}/embed/movie/${tmdbId}`;

    return {
      providerId: this.id,
      tmdbId,
      title: 'Movie',
      type: 'movie',
      available: true,
      stream: {
        available: true,
        type: 'embed',
        url: streamUrl,
        providerName: this.name,
        providerId: this.id,
        quality: 'Auto HD',
        embedPolicy: this.getEmbedPolicy(),
      },
    };
  }

  async getTVShow(tmdbId: number): Promise<StreamingTVShow | null> {
    if (!tmdbId || isNaN(tmdbId)) return null;

    return {
      providerId: this.id,
      tmdbId,
      title: 'TV Series',
      type: 'tv',
      available: true,
      seasons: [],
    };
  }

  async getTVEpisode(tmdbId: number, season: number, episode: number): Promise<StreamingEpisode | null> {
    if (!tmdbId || isNaN(tmdbId)) return null;

    const streamUrl = `${this.baseUrl}/embed/tv/${tmdbId}/${season}/${episode}`;

    return {
      episodeNumber: episode,
      seasonNumber: season,
      title: `Episode ${episode}`,
      available: true,
      stream: {
        available: true,
        type: 'embed',
        url: streamUrl,
        providerName: this.name,
        providerId: this.id,
        quality: 'Auto HD',
        embedPolicy: this.getEmbedPolicy(),
      },
    };
  }
}

export const vidSrcToProvider = new VidSrcToProvider();
export const vidSrcProvider = vidSrcToProvider;
