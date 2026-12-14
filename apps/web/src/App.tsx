import React, { useMemo, useState } from 'react';
import type { PetCredentials } from '@grooming/shared';
import { setPetVoice } from './audio/sound.js';
import { readPreview } from './debug.js';
import { clearPetCredentials, loadPetCredentials, restartAfterEnding } from './net/petApi.js';
import { createGameSession } from './store/gameSession.js';
import { EndingPreview } from './ui/EndingPreview.js';
import { GameScreen } from './ui/GameScreen.js';
import { PetCreateFlow } from './ui/PetCreateFlow.js';
import { SoundControls } from './ui/SoundControls.js';
import { SoundPreview } from './ui/SoundPreview.js';

function readSavedCredentials(): PetCredentials | null {
  try {
    return loadPetCredentials();
  } catch {
    return null;
  }
}

/**
 * 9:16 세로 화면 하나 안에 모든 화면을 그린다 (메인페이지 .app).
 * 저장된 펫이 있으면 바로 메인 화면, 없으면 생성 화면.
 */
export function App(): React.ReactElement {
  const [preview, setPreview] = useState(() => readPreview(window.location.search));
  const [credentials, setCredentials] = useState(readSavedCredentials);
  const session = useMemo(
    () => (credentials ? createGameSession(credentials) : null),
    [credentials],
  );

  function leaveGame(): void {
    setPetVoice(null);
    setCredentials(null);
  }

  let content: React.ReactElement;
  if (preview === 'sound') {
    content = (
      <main className="screen">
        <SoundPreview onExit={() => setPreview(null)} />
      </main>
    );
  } else if (preview) {
    content = (
      <main className="screen">
        <EndingPreview initial={preview} onExit={() => setPreview(null)} />
      </main>
    );
  } else if (session) {
    content = (
      <GameScreen
        key={session.petId}
        session={session}
        onRestart={async () => {
          await restartAfterEnding();
          leaveGame();
        }}
        onForget={() => {
          clearPetCredentials();
          leaveGame();
        }}
      />
    );
  } else {
    content = (
      <main className="screen">
        <header className="title-block">
          <h1>그루밍 온라인</h1>
          <p>친구 얼굴을 한 동물을 하루 두 번의 일과로 키워요</p>
        </header>
        <PetCreateFlow
          onCreated={setPetVoice}
          onStart={() => setCredentials(readSavedCredentials())}
        />
      </main>
    );
  }

  const inGame = !preview && session !== null;
  return (
    <div className={`app${inGame ? ' app--game' : ''}`}>
      {/* 화면 위쪽에 있으므로 Tab 순서도 먼저 (위치는 CSS absolute) */}
      <SoundControls />
      {content}
    </div>
  );
}
