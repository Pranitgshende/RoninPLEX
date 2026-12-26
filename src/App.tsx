import React, { useState, useEffect } from 'react';
import { Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { Navbar } from './components/common/Navbar';
import { Footer } from './components/common/Footer';
import { ToastContainer } from './components/common/Toast';
import { OfflineScreen } from './components/common/OfflineScreen';
import { OnboardingModal } from './components/modals/OnboardingModal';
import { PreferencesModal } from './components/modals/PreferencesModal';
import { TMDBOnboardingModal } from './components/modals/TMDBOnboardingModal';
import { RoninIntro } from './components/startup/RoninIntro';
import { PersistentPlayerHost } from './components/player/PersistentPlayerHost';
import { RoninWindowRibbon } from './components/window/RoninWindowRibbon';
import { roninTools, IRoninNavigationDelegate } from './services/ronin';
import { RoninUIProvider, useRoninUI } from './context/RoninUIContext';
import { RoninModal, RoninHUD } from './components/ronin';

// Pages
import { Home } from './pages/Home';
import { Movies } from './pages/Movies';
import { TvShows } from './pages/TvShows';
import { Anime } from './pages/Anime';
import { AnimeDetails } from './pages/AnimeDetails';
import { Discover } from './pages/Discover';
import { DecisionHelper } from './pages/DecisionHelper';
import { Search } from './pages/Search';
import { MovieDetails } from './pages/MovieDetails';
import { TvDetails } from './pages/TvDetails';
import { Watch } from './pages/Watch';
import { Watchlist } from './pages/Watchlist';
import { Settings } from './pages/Settings';
import { NotFound } from './pages/NotFound';

import { useAppLifecycle } from './context/AppLifecycleContext';
import { useRefresh } from './context/RefreshContext';
import { ScrollToTop } from './components/common/ScrollToTop';

const AppContent: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const isWatchPage = /^\/watch(\/|$)/.test(location.pathname);
  const { isIntroComplete, completeIntro, appState } = useAppLifecycle();
  const { triggerRefresh } = useRefresh();
  const { toggleRonin } = useRoninUI();

  // Register Ronin AI Navigation Delegate with React Router
  useEffect(() => {
    const navDelegate: IRoninNavigationDelegate = {
      navigate: (path: string) => {
        navigate(path);
      },
    };
    roninTools.setNavigationDelegate(navDelegate);
    return () => {
      roninTools.setNavigationDelegate(null);
    };
  }, [navigate]);

  // Global Ctrl+K / Cmd+K Capture Listener
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        e.stopPropagation();
        toggleRonin();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown, { capture: true });
    };
  }, [toggleRonin]);

  // Global Refresh Shortcuts (F5 / Ctrl+R soft refresh, Ctrl+Shift+R hard reload)
  useEffect(() => {
    const handleRefreshKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditable) return;

      const isMod = e.ctrlKey || e.metaKey;
      const isHardReload = isMod && e.shiftKey && e.key.toLowerCase() === 'r';
      if (isHardReload) {
        e.preventDefault();
        triggerRefresh({ hard: true });
        return;
      }

      const isSoftRefresh = (e.key === 'F5' && !isMod) || (isMod && !e.shiftKey && e.key.toLowerCase() === 'r');
      if (isSoftRefresh && !isWatchPage) {
        e.preventDefault();
        triggerRefresh();
      }
    };

    window.addEventListener('keydown', handleRefreshKeyDown);
    return () => {
      window.removeEventListener('keydown', handleRefreshKeyDown);
    };
  }, [triggerRefresh, isWatchPage]);

  return (
    <div className="flex flex-col min-h-screen bg-background text-slate-100 font-sans selection:bg-brand-600 selection:text-white">
      <ScrollToTop />
      <RoninWindowRibbon />
      {!isIntroComplete && (
        <RoninIntro onComplete={completeIntro} isAppReady={appState === 'ready'} />
      )}

      {!isWatchPage && <Navbar />}

      <main className="flex-grow">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/movies" element={<Movies />} />
          <Route path="/tv" element={<TvShows />} />
          <Route path="/anime" element={<Anime />} />
          <Route path="/discover" element={<Discover />} />
          <Route path="/decision" element={<DecisionHelper />} />
          <Route path="/search" element={<Search />} />
          <Route path="/movie/:id" element={<MovieDetails />} />
          <Route path="/tv/:id" element={<TvDetails />} />
          <Route path="/anime/:id" element={<AnimeDetails />} />
          <Route path="/watch/movie/:id" element={<Watch />} />
          <Route path="/watch/tv/:id/:season/:episode" element={<Watch />} />
          <Route path="/watch/anime/:id/:episode" element={<Watch />} />
          <Route path="/watchlist" element={<Watchlist />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>

      {!isWatchPage && <Footer />}

      {/* Global Modals & Notifications */}
      <OfflineScreen />
      <OnboardingModal />
      <PreferencesModal />
      <TMDBOnboardingModal />
      <PersistentPlayerHost />
      <ToastContainer />
      <RoninModal />
      <RoninHUD />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <RoninUIProvider>
      <AppContent />
    </RoninUIProvider>
  );
};

export default App;
