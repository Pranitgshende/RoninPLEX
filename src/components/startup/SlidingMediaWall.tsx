import React, { useMemo } from 'react';
import { useReducedMotion } from '../../animation/hooks/useReducedMotion';
import { getBackdropUrl } from '../../utils/helpers';
import { introAssetPreloader, createDeterministicFallback } from '../../services/intro/IntroAssetPreloader';

interface MediaCardData {
  id: number | string;
  title: string;
  imageUrl: string;
}

// Curated cinematic list of titles from RoninPLEX library (All verified 200 OK on TMDB CDN)
const WALL_ITEMS: MediaCardData[] = [
  // Row 1 items (Cinema Blockbusters)
  { id: 'dune2', title: 'Dune: Part Two', imageUrl: getBackdropUrl('/eZ239CUp1d6OryZEBPnO2n87gMG.jpg', 'medium') },
  { id: 'oppenheimer', title: 'Oppenheimer', imageUrl: getBackdropUrl('/neeNHeXjMF5fXoCJRsOmkNGC7q.jpg', 'medium') },
  { id: 'spiderverse', title: 'Across the Spider-Verse', imageUrl: getBackdropUrl('/4HodYYKEIsGOdinkGi2Ucz6X9i0.jpg', 'medium') },
  { id: 'interstellar', title: 'Interstellar', imageUrl: getBackdropUrl('/xJHokMbljvjADYdit5fK5VQsXEG.jpg', 'medium') },
  { id: 'bladerunner', title: 'Blade Runner 2049', imageUrl: getBackdropUrl('/gNdLJU9TxrpGx4dkZidjys3fyy0.jpg', 'medium') },
  { id: 'batman', title: 'The Batman', imageUrl: getBackdropUrl('/b0PlSFdDwbyK0cf5RxwDpaOJQvQ.jpg', 'medium') },
  
  // Row 2 items (Prestige Series)
  { id: 'arcane', title: 'Arcane', imageUrl: getBackdropUrl('/5cvnxEHT3e39DvT6ARw4GNCFrB0.jpg', 'medium') },
  { id: 'shogun', title: 'Shōgun', imageUrl: getBackdropUrl('/bwSmgmd90hCWwqOKQYTEraeOZhJ.jpg', 'medium') },
  { id: 'strangerthings', title: 'Stranger Things', imageUrl: getBackdropUrl('/56v2KjBlU4XaOv9rVYEQypROD7P.jpg', 'medium') },
  { id: 'lastofus', title: 'The Last of Us', imageUrl: getBackdropUrl('/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg', 'medium') },
  { id: 'severance', title: 'Severance', imageUrl: getBackdropUrl('/ixgFmf1X59PUZam2qbAfskx2gQr.jpg', 'medium') },
  { id: 'fallout', title: 'Fallout', imageUrl: getBackdropUrl('/coaPCIqQBPUZsOnJcWZxhaORcDT.jpg', 'medium') },

  // Row 3 items (Anime Legends)
  { id: 'demonslayer', title: 'Demon Slayer', imageUrl: getBackdropUrl('/1RgPyOhN4DRs225BGTlHJqCudII.jpg', 'medium') },
  { id: 'jjk', title: 'Jujutsu Kaisen', imageUrl: getBackdropUrl('/qpin8cASXEVtwhzNsprHYFiOAGk.jpg', 'medium') },
  { id: 'aot', title: 'Attack on Titan', imageUrl: getBackdropUrl('/rqbCbjB19amtOtFQbb3K2lgm2zv.jpg', 'medium') },
  { id: 'edgerunners', title: 'Cyberpunk: Edgerunners', imageUrl: getBackdropUrl('/w0lU7U89Fm4K8BQD4hJQpQthxu9.jpg', 'medium') },
  { id: 'chainsawman', title: 'Chainsaw Man', imageUrl: getBackdropUrl('/5DUMPBSnHOZsbBv81GFXZXvDpo6.jpg', 'medium') },
  { id: 'spiritedaway', title: 'Spirited Away', imageUrl: getBackdropUrl('/dyJvKsNs2KP8qQnAXbRwDjblViy.jpg', 'medium') },

  // Row 4 items (Epic Action & Thrillers)
  { id: 'inception', title: 'Inception', imageUrl: getBackdropUrl('/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg', 'medium') },
  { id: 'darkknight', title: 'The Dark Knight', imageUrl: getBackdropUrl('/9FE5eD92WfVCiivM9Pq9GVSrlWk.jpg', 'medium') },
  { id: 'matrix', title: 'The Matrix', imageUrl: getBackdropUrl('/tlm8UkiQsitc8rSuIAscQDCnP8d.jpg', 'medium') },
  { id: 'gladiator', title: 'Gladiator', imageUrl: getBackdropUrl('/jhk6D8pim3yaByu1801kMoxXFaX.jpg', 'medium') },
  { id: 'avatar', title: 'Avatar: The Way of Water', imageUrl: getBackdropUrl('/kJsPVzdyBrYHLomuNv5SJDXUQ2f.jpg', 'medium') },
  { id: 'topgun', title: 'Top Gun: Maverick', imageUrl: getBackdropUrl('/AaV1YIdWKnjAIAOe8UUKBFm327v.jpg', 'medium') },

  // Row 5 items (Cinematic Masterpieces)
  { id: 'godfather', title: 'The Godfather', imageUrl: getBackdropUrl('/tmU7GeKVybMWFButWEGl2M4GeiP.jpg', 'medium') },
  { id: 'pulpfiction', title: 'Pulp Fiction', imageUrl: getBackdropUrl('/suaEOtk1N1sgg2MTM7oZd2cfVp3.jpg', 'medium') },
  { id: 'fightclub', title: 'Fight Club', imageUrl: getBackdropUrl('/hZkgoQYus5vegHoetLkCJzb17zJ.jpg', 'medium') },
  { id: 'goodfellas', title: 'GoodFellas', imageUrl: getBackdropUrl('/sw7mordbZxgITU877yTpZCud90M.jpg', 'medium') },
  { id: 'lotr', title: 'The Lord of the Rings', imageUrl: getBackdropUrl('/2u7zbn8EudG6kLlBzUYqP8RyFU4.jpg', 'medium') },
  { id: 'yourname', title: 'Your Name', imageUrl: getBackdropUrl('/mMtUybQ6hL24FXo0F3Z4j2KG7kZ.jpg', 'medium') },
];

const ROW_CONFIGS = [
  { direction: 'left' as const, duration: 48, startIndex: 0, count: 6 },
  { direction: 'right' as const, duration: 56, startIndex: 6, count: 6 },
  { direction: 'left' as const, duration: 42, startIndex: 12, count: 6 },
  { direction: 'right' as const, duration: 52, startIndex: 18, count: 6 },
  { direction: 'left' as const, duration: 46, startIndex: 24, count: 6 },
];

interface SlidingMediaWallProps {
  assetsReady?: boolean;
}

export const SlidingMediaWall: React.FC<SlidingMediaWallProps> = ({ assetsReady }) => {
  const reducedMotion = useReducedMotion();

  // Create card slices for each of the 5 rows with preloaded assets
  const rowData = useMemo(() => {
    const preloaded = introAssetPreloader.getAssets();
    const assetMap = new Map(preloaded.map(a => [a.id, a.resolvedUrl]));

    return ROW_CONFIGS.map((config) => {
      const items = WALL_ITEMS.slice(config.startIndex, config.startIndex + config.count).map(card => ({
        ...card,
        imageUrl: assetMap.get(card.id as string) || card.imageUrl,
      }));
      // Double the array for seamless infinite looping
      return {
        ...config,
        items: [...items, ...items],
      };
    });
  }, [assetsReady]);

  return (
    <div 
      className="absolute -inset-10 z-0 overflow-hidden pointer-events-none select-none flex flex-col justify-around opacity-70 transform -rotate-1 scale-105"
      aria-hidden="true"
    >
      {rowData.map((row, rowIdx) => {
        const animationClass = reducedMotion
          ? ''
          : row.direction === 'left'
          ? 'animate-media-wall-left'
          : 'animate-media-wall-right';

        return (
          <div 
            key={`row-${rowIdx}`}
            className="flex items-center overflow-hidden py-1"
            style={{
              ['--media-wall-duration' as any]: `${row.duration}s`,
            }}
          >
            <div className={`flex items-center gap-3.5 shrink-0 ${animationClass}`}>
              {row.items.map((card, cardIdx) => (
                <div
                  key={`${card.id}-${cardIdx}`}
                  className="w-48 sm:w-56 md:w-64 aspect-[16/9] rounded-xl overflow-hidden relative bg-surface-200/90 border border-white/10 shadow-lg shadow-black/40 shrink-0"
                >
                  <img
                    src={card.imageUrl}
                    alt=""
                    loading="eager"
                    decoding="async"
                    onError={(e) => {
                      // Never leave card blank or hidden; substitute deterministic branded fallback
                      const target = e.currentTarget;
                      const fallback = createDeterministicFallback(card.title);
                      if (target.src !== fallback) {
                        target.src = fallback;
                      }
                      target.style.display = 'block';
                    }}
                    className="w-full h-full object-cover brightness-75 contrast-110"
                  />
                  {/* Subtle card sheen */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-white/5 pointer-events-none" />
                </div>
              ))}
            </div>
          </div>
        );
      })}

      {/* Cinematic Radial Scrim: Darkens the center behind the fixed logo for sharp contrast */}
      <div 
        className="absolute inset-0 z-10 pointer-events-none"
        style={{
          background: 'radial-gradient(ellipse 65% 65% at 50% 50%, rgba(9, 10, 15, 0.50) 0%, rgba(9, 10, 15, 0.30) 45%, rgba(9, 10, 15, 0.70) 100%)',
        }}
      />
    </div>
  );
};
