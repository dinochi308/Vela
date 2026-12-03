import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';
import { installDesktopBridge } from './desktop/bridgeInstall';

// Wire the desktop bridge (Electron preload or Tauri invoke) before the app
// mounts, so useDocuments sees window.velaDesktop on first effect.
installDesktopBridge(window as unknown as Record<string, unknown>);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
