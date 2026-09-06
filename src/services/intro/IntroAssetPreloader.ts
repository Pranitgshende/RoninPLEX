/**
 * RoninPLEX — Intro Asset Preloader & Persistent Cache
 * Ensures every visible card in the startup intro media wall has a real, preloaded image
 * before the animation begins. Prevents empty slots, broken images, and indefinite startup hangs.
 */

import { LOCAL_INTRO_ASSETS } from '../../assets/intro';

export interface IntroCardAsset {
  id: string;
  title: string;
  backdropPath: string;
  resolvedUrl: string;
}

const CACHE_NAME = 'roninplex-intro-cache-v1';
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w780';

// 30 Curated and verified 200 OK titles and backdrop paths
export const CURATED_INTRO_ASSETS: Array<{ id: string; title: string; backdropPath: string }> = [
  // Row 1: Cinema Blockbusters
  { id: 'dune2', title: 'Dune: Part Two', backdropPath: '/eZ239CUp1d6OryZEBPnO2n87gMG.jpg' },
  { id: 'oppenheimer', title: 'Oppenheimer', backdropPath: '/neeNHeXjMF5fXoCJRsOmkNGC7q.jpg' },
  { id: 'spiderverse', title: 'Across the Spider-Verse', backdropPath: '/4HodYYKEIsGOdinkGi2Ucz6X9i0.jpg' },
  { id: 'interstellar', title: 'Interstellar', backdropPath: '/xJHokMbljvjADYdit5fK5VQsXEG.jpg' },
  { id: 'bladerunner', title: 'Blade Runner 2049', backdropPath: '/gNdLJU9TxrpGx4dkZidjys3fyy0.jpg' },
  { id: 'batman', title: 'The Batman', backdropPath: '/b0PlSFdDwbyK0cf5RxwDpaOJQvQ.jpg' },

  // Row 2: Prestige Series
  { id: 'arcane', title: 'Arcane', backdropPath: '/5cvnxEHT3e39DvT6ARw4GNCFrB0.jpg' },
  { id: 'shogun', title: 'Shōgun', backdropPath: '/bwSmgmd90hCWwqOKQYTEraeOZhJ.jpg' },
  { id: 'strangerthings', title: 'Stranger Things', backdropPath: '/56v2KjBlU4XaOv9rVYEQypROD7P.jpg' },
  { id: 'lastofus', title: 'The Last of Us', backdropPath: '/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg' },
  { id: 'severance', title: 'Severance', backdropPath: '/ixgFmf1X59PUZam2qbAfskx2gQr.jpg' },
  { id: 'fallout', title: 'Fallout', backdropPath: '/coaPCIqQBPUZsOnJcWZxhaORcDT.jpg' },

  // Row 3: Anime Legends
  { id: 'demonslayer', title: 'Demon Slayer', backdropPath: '/1RgPyOhN4DRs225BGTlHJqCudII.jpg' },
  { id: 'jjk', title: 'Jujutsu Kaisen', backdropPath: '/qpin8cASXEVtwhzNsprHYFiOAGk.jpg' },
  { id: 'aot', title: 'Attack on Titan', backdropPath: '/rqbCbjB19amtOtFQbb3K2lgm2zv.jpg' },
  { id: 'edgerunners', title: 'Cyberpunk: Edgerunners', backdropPath: '/w0lU7U89Fm4K8BQD4hJQpQthxu9.jpg' },
  { id: 'chainsawman', title: 'Chainsaw Man', backdropPath: '/5DUMPBSnHOZsbBv81GFXZXvDpo6.jpg' },
  { id: 'spiritedaway', title: 'Spirited Away', backdropPath: '/dyJvKsNs2KP8qQnAXbRwDjblViy.jpg' },

  // Row 4: Epic Action & Thrillers
  { id: 'inception', title: 'Inception', backdropPath: '/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg' },
  { id: 'darkknight', title: 'The Dark Knight', backdropPath: '/9FE5eD92WfVCiivM9Pq9GVSrlWk.jpg' },
  { id: 'matrix', title: 'The Matrix', backdropPath: '/tlm8UkiQsitc8rSuIAscQDCnP8d.jpg' },
  { id: 'gladiator', title: 'Gladiator', backdropPath: '/jhk6D8pim3yaByu1801kMoxXFaX.jpg' },
  { id: 'avatar', title: 'Avatar: The Way of Water', backdropPath: '/kJsPVzdyBrYHLomuNv5SJDXUQ2f.jpg' },
  { id: 'topgun', title: 'Top Gun: Maverick', backdropPath: '/AaV1YIdWKnjAIAOe8UUKBFm327v.jpg' },

  // Row 5: Cinematic Masterpieces
  { id: 'godfather', title: 'The Godfather', backdropPath: '/tmU7GeKVybMWFButWEGl2M4GeiP.jpg' },
  { id: 'pulpfiction', title: 'Pulp Fiction', backdropPath: '/suaEOtk1N1sgg2MTM7oZd2cfVp3.jpg' },
  { id: 'fightclub', title: 'Fight Club', backdropPath: '/hZkgoQYus5vegHoetLkCJzb17zJ.jpg' },
  { id: 'goodfellas', title: 'GoodFellas', backdropPath: '/sw7mordbZxgITU877yTpZCud90M.jpg' },
  { id: 'lotr', title: 'The Lord of the Rings', backdropPath: '/2u7zbn8EudG6kLlBzUYqP8RyFU4.jpg' },
  { id: 'yourname', title: 'Your Name', backdropPath: '/mMtUybQ6hL24FXo0F3Z4j2KG7kZ.jpg' },
];

/**
 * Generate a deterministic cyberpunk glass SVG backdrop fallback if offline and uncached.
 */
export function createDeterministicFallback(title: string): string {
  const safeTitle = title.replace(/[<>&"]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="780" height="438" viewBox="0 0 780 438">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#181329"/>
        <stop offset="50%" stop-color="#100d1e"/>
        <stop offset="100%" stop-color="#090a0f"/>
      </linearGradient>
      <linearGradient id="accent" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#8b5cf6" stop-opacity="0.4"/>
        <stop offset="100%" stop-color="#6366f1" stop-opacity="0.1"/>
      </linearGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
    <rect x="20" y="20" width="740" height="398" rx="16" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1.5"/>
    <rect x="30" y="30" width="720" height="6" rx="3" fill="url(#accent)"/>
    <text x="50%" y="46%" dominant-baseline="middle" text-anchor="middle" fill="#e2e8f0" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif" font-weight="700" font-size="28" letter-spacing="1">${safeTitle}</text>
    <text x="50%" y="60%" dominant-baseline="middle" text-anchor="middle" fill="#a78bfa" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif" font-weight="600" font-size="14" letter-spacing="3">RONINPLEX CINEMA</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

class IntroAssetPreloaderService {
  private resolvedAssets: Map<string, string> = new Map();
  private isPreloaded: boolean = false;
  private preloadPromise: Promise<IntroCardAsset[]> | null = null;
  private readonly MAX_CONCURRENT = 4;
  private readonly PER_ASSET_TIMEOUT_MS = 2500;
  private readonly GLOBAL_TIMEOUT_MS = 3500;

  constructor() {
    // Populate immediately with bundled local WebP assets for instant offline startup
    for (const item of CURATED_INTRO_ASSETS) {
      const localUrl = LOCAL_INTRO_ASSETS[item.id];
      if (localUrl) {
        this.resolvedAssets.set(item.id, localUrl);
      }
    }
    if (this.resolvedAssets.size >= CURATED_INTRO_ASSETS.length) {
      this.isPreloaded = true;
    }
  }

  /**
   * Main preloader call: guarantees all 30 intro items have valid resolved URLs
   * before the intro starts, with persistent cache lookup and bounded execution.
   */
  public async preloadAll(): Promise<IntroCardAsset[]> {
    if (this.isPreloaded && this.resolvedAssets.size >= CURATED_INTRO_ASSETS.length) {
      return this.getAssets();
    }
    if (this.preloadPromise) {
      return this.preloadPromise;
    }

    this.preloadPromise = this.executePreload();
    return this.preloadPromise;
  }

  private async executePreload(): Promise<IntroCardAsset[]> {
    const timeoutPromise = new Promise<void>((resolve) => {
      setTimeout(resolve, this.GLOBAL_TIMEOUT_MS);
    });

    const workPromise = (async () => {
      let cache: Cache | null = null;
      if (typeof window !== 'undefined' && 'caches' in window) {
        try {
          cache = await caches.open(CACHE_NAME);
        } catch {
          cache = null;
        }
      }

      // Process in bounded batches
      const items = [...CURATED_INTRO_ASSETS];
      const batchSize = this.MAX_CONCURRENT;

      for (let i = 0; i < items.length; i += batchSize) {
        const batch = items.slice(i, i + batchSize);
        await Promise.allSettled(
          batch.map(item => this.loadSingleAsset(item, cache))
        );
      }
    })();

    // Bounded startup: either preloading completes or timeout triggers
    await Promise.race([workPromise, timeoutPromise]);

    // Fill any missing assets with deterministic fallbacks so there are NEVER empty cards
    for (const item of CURATED_INTRO_ASSETS) {
      if (!this.resolvedAssets.has(item.id)) {
        const fallbackUrl = createDeterministicFallback(item.title);
        this.resolvedAssets.set(item.id, fallbackUrl);
      }
    }

    this.isPreloaded = true;
    return this.getAssets();
  }

  private async loadSingleAsset(
    item: { id: string; title: string; backdropPath: string },
    cache: Cache | null
  ): Promise<void> {
    const remoteUrl = `${TMDB_IMAGE_BASE}${item.backdropPath}`;

    // 1. Check persistent CacheStorage
    if (cache) {
      try {
        const cachedRes = await cache.match(remoteUrl);
        if (cachedRes && cachedRes.ok) {
          const blob = await cachedRes.blob();
          if (blob.size > 1000 && !blob.type.includes('html')) {
            const objectUrl = URL.createObjectURL(blob);
            const decoded = await this.decodeImage(objectUrl);
            if (decoded) {
              this.resolvedAssets.set(item.id, objectUrl);
              return;
            }
          }
        }
      } catch {
        // Cache miss or read error, proceed to network fetch
      }
    }

    // 2. Network download with timeout and validation
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.PER_ASSET_TIMEOUT_MS);

      const res = await fetch(remoteUrl, { signal: controller.signal });
      clearTimeout(timer);

      if (res.ok) {
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('image/')) {
          const clone = res.clone();
          const blob = await res.blob();
          if (blob.size > 1000) {
            const objectUrl = URL.createObjectURL(blob);
            const decoded = await this.decodeImage(objectUrl);
            if (decoded) {
              this.resolvedAssets.set(item.id, objectUrl);

              // Store valid response in cache asynchronously
              if (cache) {
                cache.put(remoteUrl, clone).catch(() => {});
              }
              return;
            }
          }
        }
      }
    } catch {
      // Network failure / timeout
    }

    // 3. Fallback to direct TMDB URL if reachable, else deterministic SVG fallback
    const directDecoded = await this.decodeImage(remoteUrl);
    if (directDecoded) {
      this.resolvedAssets.set(item.id, remoteUrl);
    } else {
      this.resolvedAssets.set(item.id, createDeterministicFallback(item.title));
    }
  }

  private decodeImage(src: string): Promise<boolean> {
    return new Promise((resolve) => {
      if (typeof window === 'undefined') {
        resolve(true);
        return;
      }
      const img = new Image();
      img.src = src;
      img.decode()
        .then(() => resolve(true))
        .catch(() => {
          img.onload = () => resolve(true);
          img.onerror = () => resolve(false);
        });
    });
  }

  /**
   * Returns current resolved assets. Guarantees 1:1 mapping with CURATED_INTRO_ASSETS.
   */
  public getAssets(): IntroCardAsset[] {
    return CURATED_INTRO_ASSETS.map(item => {
      const resolvedUrl = this.resolvedAssets.get(item.id) || createDeterministicFallback(item.title);
      return {
        id: item.id,
        title: item.title,
        backdropPath: item.backdropPath,
        resolvedUrl,
      };
    });
  }

  /**
   * Check if assets are ready.
   */
  public isReady(): boolean {
    return this.isPreloaded && this.resolvedAssets.size >= CURATED_INTRO_ASSETS.length;
  }
}

export const introAssetPreloader = new IntroAssetPreloaderService();
