import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { UpdateProgressWindow } from './components/UpdateProgressWindow';
import './index.css';
import { installDesktopBridge } from './desktop/bridgeInstall';

// Wire the desktop bridge (Electron preload or Tauri invoke) before the app
// mounts, so useDocuments sees window.velaDesktop on first effect.
installDesktopBridge(window as unknown as Record<string, unknown>);

const isUpdateProgressWindow =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('window') === 'update-progress';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isUpdateProgressWindow ? <UpdateProgressWindow /> : <App />}
  </StrictMode>
);
