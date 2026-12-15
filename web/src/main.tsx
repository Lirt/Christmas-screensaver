import './ui/install'; // registers the beforeinstallprompt listener before anything else
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/theme.css';
import { App } from './App';
import { startQualityGovernor } from './stage/quality';

// A lazy chunk that no longer exists (the app was redeployed while this page was open): reload once to get the new
// build. The flag keeps a missing file from causing a reload loop.
window.addEventListener('vite:preloadError', (e) => {
  try {
    const last = Number(sessionStorage.getItem('xmas.reloaded') ?? 0);
    if (Date.now() - last < 60_000) return;
    sessionStorage.setItem('xmas.reloaded', String(Date.now()));
  } catch {
    return;
  }
  e.preventDefault();
  location.reload();
});

// Render quality tier: starts on high + frame-time governor (docs/spec/architecture.md "Performance"). Phone app and wall.
startQualityGovernor();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
