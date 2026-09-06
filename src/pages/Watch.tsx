import React, { useEffect } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import { usePlayback, PlaybackType } from '../context/PlaybackContext';
import { useAppReadyWhen } from '../hooks/useAppReadyWhen';

export const Watch: React.FC = () => {
  const { id, season: seasonParam, episode: episodeParam } = useParams<{
    id: string;
    season?: string;
    episode?: string;
  }>();
  const location = useLocation();

  const playback = usePlayback();
  const {
    play,
    setPresentationMode,
    mediaId: currentMediaId,
    mediaType: currentMediaType,
    seasonNumber: currentSeason,
    episodeNumber: currentEpisode,
    presentationMode,
  } = playback;

  const mediaId = id ? parseInt(id, 10) : 0;
  const isAnime = location.pathname.startsWith('/watch/anime');
  const isTV = Boolean(!isAnime && seasonParam !== undefined && episodeParam !== undefined);
  
  const mediaType: PlaybackType = isAnime ? 'anime' : isTV ? 'tv' : 'movie';
  const seasonNumber = seasonParam ? parseInt(seasonParam, 10) : undefined;
  const episodeNumber = episodeParam ? parseInt(episodeParam, 10) : undefined;

  // Signal route readiness (for Phase 5 integration)
  // We can say it's ready immediately since the player host is global and loading overlay will render there
  useAppReadyWhen(true);

  useEffect(() => {
    // Check if the requested media is ALREADY playing in the persistent host
    const isAlreadyPlaying =
      presentationMode !== 'CLOSED' &&
      currentMediaId === mediaId &&
      currentMediaType === mediaType &&
      (!isTV || (currentSeason === seasonNumber && currentEpisode === episodeNumber)) &&
      (!isAnime || currentEpisode === episodeNumber);

    if (!isAlreadyPlaying && mediaId && mediaType) {
      play(mediaId, mediaType, seasonNumber, episodeNumber);
    }
    
    // When on this route, presentation mode is FULL
    setPresentationMode('FULL');
    
    return () => {
      // In-app PiP architecture: Navigating away from /watch preserves the active player
      // in the persistent host. Explicit termination is handled via closePlayer in player/PiP controls.
    };
  }, [
    mediaId,
    mediaType,
    seasonNumber,
    episodeNumber,
    play,
    setPresentationMode,
    presentationMode,
    currentMediaId,
    currentMediaType,
    currentSeason,
    currentEpisode,
    isTV,
    isAnime,
  ]);

  // The actual player UI is rendered by PersistentPlayerHost inside App.tsx
  // We just return an empty container that acts as the background for FULL mode.
  return (
    <div className="w-full h-screen bg-black" aria-hidden="true" />
  );
};
