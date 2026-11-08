import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/michroma';
import '@fontsource-variable/archivo/wdth.css';
import '@fontsource-variable/doto';
import './styles/global.css';
import App from './App.tsx';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
