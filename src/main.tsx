import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/host-grotesk/wght.css';
import './styles/global.css';
import App from './App.tsx';
import { applyStage } from './lib/stage.ts';
import { expect } from './lib/ready.ts';

// the loader stays until the app is mounted and the sky is in the print (App adds the painting on a first visit)
expect('app', 'sky');

// size the panel to the stage before the first paint, and keep it fitted
applyStage();
window.addEventListener('resize', applyStage);
// a phone's keyboard: the visible part of the page shrinks and pans; the stage refits there
window.visualViewport?.addEventListener('resize', applyStage);
window.visualViewport?.addEventListener('scroll', applyStage);
window.addEventListener('focusin', () => requestAnimationFrame(applyStage));
window.addEventListener('focusout', () => window.setTimeout(applyStage, 60));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
