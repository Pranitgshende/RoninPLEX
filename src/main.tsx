import './shims';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { UserProvider } from './context/UserContext';
import { ApiKeyProvider } from './context/ApiKeyContext';
import { AppLifecycleProvider } from './context/AppLifecycleContext';
import { PlaybackProvider } from './context/PlaybackContext';
import { RefreshProvider } from './context/RefreshContext';
import { GlobalErrorBoundary } from './components/common/GlobalErrorBoundary';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <GlobalErrorBoundary>
      <HashRouter>
        <ApiKeyProvider>
          <UserProvider>
            <RefreshProvider>
              <AppLifecycleProvider>
                <PlaybackProvider>
                  <App />
                </PlaybackProvider>
              </AppLifecycleProvider>
            </RefreshProvider>
          </UserProvider>
        </ApiKeyProvider>
      </HashRouter>
    </GlobalErrorBoundary>
  </React.StrictMode>,
);
