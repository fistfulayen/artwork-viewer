'use client';
import { useMemo, useState } from 'react';
import { OnChainArtworkViewer } from '@hedvigian/artwork-viewer';
import { readPlaylist } from '@hedvigian/artwork-viewer/playlist';
import '@hedvigian/artwork-viewer/viewer.css';

// In a Next.js app import Display in a page and pass serializable playlist data.
export function Display({ playlist }: { playlist: unknown }) {
  const tracks = useMemo(() => {
    try {
      return readPlaylist(playlist);
    } catch {
      return [];
    }
  }, [playlist]);
  const [index, select] = useState(0);
  if (!tracks.length) return <p role="alert">Check the playlist source and medium for each work.</p>;
  const position = index % tracks.length;
  const work = tracks[position];
  return (
    <main style={{ height: '100dvh', display: 'grid', gridTemplateRows: '1fr auto', background: '#121722' }}>
      <div style={{ minHeight: 0 }}>
        <OnChainArtworkViewer
          key={index}
          media={{ type: work.type, uri: work.source }}
          identity={{ ...work.identity, title: work.title }}
          posterPolicy="never"
          stallTimeoutMs={60000}
        />
      </div>
      <div>
        <button onClick={() => select(index + 1)}>Next</button>
        <button onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}>
          Fullscreen
        </button>
      </div>
    </main>
  );
}
