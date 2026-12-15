import './ui/install'; // registers the beforeinstallprompt listener before anything else
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/theme.css';
import { App } from './App';
import { startQualityGovernor } from './stage/quality';

// Render quality tier: starts on high + frame-time governor (docs/spec/architecture.md "Performance"). Phone app and wall.
startQualityGovernor();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
