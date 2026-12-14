import React, { useState } from 'react';
import { setPetVoice } from './audio/sound.js';
import { readEndingPreview } from './debug.js';
import { EndingPreview } from './ui/EndingPreview.js';
import { PetCreateFlow } from './ui/PetCreateFlow.js';

export function App(): React.ReactElement {
  const [preview, setPreview] = useState(() => readEndingPreview(window.location.search));

  if (preview) {
    return (
      <main className="app-shell">
        <EndingPreview initial={preview} onExit={() => setPreview(null)} />
      </main>
    );
  }

  return (
    <main className="app-shell">
      <h1>그루밍 온라인</h1>
      <PetCreateFlow onCreated={setPetVoice} />
    </main>
  );
}
