'use client';
import { OnChainArtworkViewer } from '@hedvigian/artwork-viewer';
import '@hedvigian/artwork-viewer/viewer.css';

export function Work({ direct }: { direct: string }) {
  return (
    <div style={{ width: '100%', height: '85dvh' }}>
      <OnChainArtworkViewer
        media={{ type: 'generative', uri: direct }}
        posterPolicy="never"
        stallTimeoutMs={30000}
        onEvidence={(signal) => console.info(signal)}
        onTerminalError={() => console.warn('Check the original source')}
      />
    </div>
  );
}
