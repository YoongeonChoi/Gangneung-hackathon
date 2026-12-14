import React, { useState } from 'react';
import { setPetVoice } from './audio/sound.js';
import { readPreview } from './debug.js';
import { EndingPreview } from './ui/EndingPreview.js';
import { PetCreateFlow } from './ui/PetCreateFlow.js';
import { SoundControls } from './ui/SoundControls.js';
import { SoundPreview } from './ui/SoundPreview.js';

export function App(): React.ReactElement {
  const [preview, setPreview] = useState(() => readPreview(window.location.search));

  let content: React.ReactElement;
  if (preview === 'sound') {
    content = <SoundPreview onExit={() => setPreview(null)} />;
  } else if (preview) {
    content = <EndingPreview initial={preview} onExit={() => setPreview(null)} />;
  } else {
    content = (
      <>
        <h1>그루밍 온라인</h1>
        <PetCreateFlow onCreated={setPetVoice} />
      </>
    );
  }

  return (
    <main className="app-shell">
      <SoundControls />
      {content}
    </main>
  );
}
