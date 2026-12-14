import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { startAudio } from './audio/sound.js';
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
