import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';

// Arayüz Türkçedir: sayfanın dili tarayıcıya ve ekran okuyuculara bildirilir.
document.documentElement.lang = 'tr';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
