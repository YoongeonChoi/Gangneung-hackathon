import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PetCredentials } from '@grooming/shared';
import { setPetVoice } from './audio/sound.js';
import { readPreview } from './debug.js';
import { clearPetCredentials, deleteSavedPet, loadPetCredentials } from './net/petApi.js';
import { createGameSession } from './store/gameSession.js';
import { EndingPreview } from './ui/EndingPreview.js';
import { GameScreen } from './ui/GameScreen.js';
import { PetCreateFlow } from './ui/PetCreateFlow.js';
import { SoundControls } from './ui/SoundControls.js';
import { SoundPreview } from './ui/SoundPreview.js';
import { startOver, useStartOverKey } from './ui/startOver.js';

/** 처음부터 다시 하지 못했을 때 안내를 띄워 두는 시간 */
const START_OVER_NOTICE_MS = 4000;

interface Notice {
  text: string;
}

function readSavedCredentials(): PetCredentials | null {
  try {
    return loadPetCredentials();
  } catch {
    return null;
  }
}

/**
 * 9:16 세로 화면 하나 안에 모든 화면을 그린다 (메인페이지 .app).
 * 저장된 펫이 있으면 바로 메인 화면, 없으면 생성 화면. 어느 화면에서든 F1이면 처음부터 다시.
 */
export function App(): React.ReactElement {
  const [preview, setPreview] = useState(() => readPreview(window.location.search));
  const [credentials, setCredentials] = useState(readSavedCredentials);
  // F1로 처음부터 다시 할 때마다 올려서 생성 화면을 1단계부터 새로 그린다
  const [startCount, setStartCount] = useState(0);
  const [startOverNotice, setStartOverNotice] = useState<Notice | null>(null);
  const startingOver = useRef(false);
  const session = useMemo(
    () => (credentials ? createGameSession(credentials) : null),
    [credentials],
  );

  function leaveGame(): void {
    setPetVoice(null);
    setCredentials(null);
  }

  useStartOverKey(() => {
    if (startingOver.current) return;
    startingOver.current = true;
    void startOver({
      stopSession: () => session?.stop(),
      resumeSession: () => session?.start(),
      deleteSavedPet: () => deleteSavedPet(),
    }).then((result) => {
      startingOver.current = false;
      if (!result.ok) {
        setStartOverNotice({ text: result.message });
        return;
      }
      setStartOverNotice(null);
      setPreview(null);
      leaveGame();
      setStartCount((count) => count + 1);
    });
  });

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
          await deleteSavedPet();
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
          key={startCount}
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
      <StartOverNotice notice={startOverNotice} />
    </div>
  );
}

/** F1로 처음부터 다시 하지 못했을 때 잠깐 띄우는 안내 (모달 위에도 보인다) */
function StartOverNotice({ notice }: { notice: Notice | null }): React.ReactElement {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!notice) {
      setVisible(false);
      return;
    }
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), START_OVER_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  return (
    <div className={`toast toast--app${visible ? ' on' : ''}`} role="alert">
      {notice?.text}
    </div>
  );
}
