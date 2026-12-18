import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/host-grotesk/wght.css';
import './styles/global.css';
import App from './App.tsx';
import { applyStage } from './lib/stage.ts';

// size the panel to the stage before the first paint, and keep it fitted
applyStage();
window.addEventListener('resize', applyStage);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
