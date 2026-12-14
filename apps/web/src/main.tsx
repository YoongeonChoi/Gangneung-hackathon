import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { startAudio } from './audio/sound.js';
// Jua(OFL-1.1)를 번들에 넣어 Google Fonts 요청 없이 쓴다 (ASSETS.md)
import '@fontsource/jua';
import './styles.css';

startAudio();

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
