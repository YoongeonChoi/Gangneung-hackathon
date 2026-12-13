import React from 'react';
import { PetCreateFlow } from './ui/PetCreateFlow.js';

export function App(): React.ReactElement {
  return (
    <main className="app-shell">
      <h1>그루밍 온라인</h1>
      <PetCreateFlow />
    </main>
  );
}
