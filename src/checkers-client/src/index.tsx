import "@fontsource/pixelify-sans/latin-600.css";
import "@fontsource/press-start-2p/latin-400.css";
import 'bootstrap/dist/css/bootstrap.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LanguageProvider } from "./i18n/LanguageProvider";
import App from './App';
import { BrowserRouter } from 'react-router';

import './styles.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LanguageProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </LanguageProvider>
  </React.StrictMode>
);
