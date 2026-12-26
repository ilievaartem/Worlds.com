'use client';

import dynamic from 'next/dynamic';

// WebGL and saved player settings are only available in the browser.
const Player = dynamic(() => import('../../src/App').then(module => module.App), {
  ssr: false,
  loading: () => <main className="player-shell" role="status">Завантаження Worlds…</main>,
});

export default function Page() {
  return <Player />;
}
