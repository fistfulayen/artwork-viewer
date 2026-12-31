import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { OnChainArtworkViewer } from '../src/viewer';
import { readPlaylist } from '../src/playlist';
import { frameSource } from '../src/frame';
import { mediaTransport, resolveArtworkUrl } from '../src/source';
import { Diagnostics, labels } from './Diagnostics';
import { samples, studies } from './demo.mjs';

function initialTracks() {
  const data = document.getElementById('opening-set');
  return data ? readPlaylist(JSON.parse(data.textContent)) : samples.items.slice(0, 2);
}

function Lab() {
  const [tracks, setTracks] = useState(initialTracks);
  const [position, setPosition] = useState(0);
  const [epoch, setEpoch] = useState(0);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(false);
  const stage = useRef(null);
  const [diagnosing, setDiagnosing] = useState(false);
  const [started, setStarted] = useState(Date.now);
  const work = tracks[position];
  function move(index) {
    setStatus('loading');
    setStarted(Date.now());
    setEpoch((n) => n + 1);
    setPosition(index);
  }
  const [stallMs, setStallMs] = useState(180000);
  function load(data, budget = 180000, relayOrigin) {
    const list = readPlaylist(data, __AUTOMATION__ ? { relayOrigin } : {});
    setStallMs(budget);
    setTracks(list);
    move(0);
    setOpening(false);
    setError('');
  }
  useEffect(() => {
    if (!__AUTOMATION__) return;
    window.loadPlaylist = load;
    window.resolveArtworkUrl = (source) => frameSource(resolveArtworkUrl(source));
    return () => {
      delete window.loadPlaylist;
      delete window.resolveArtworkUrl;
    };
  }, []);
  const step = (n) => move((position + n + tracks.length) % tracks.length);
  useEffect(() => {
    const shortcut = (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.target.closest('input,select,textarea') || opening || diagnosing) return;
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  });
  return (
    <>
      <header>
        <span className="brand">
          <b aria-hidden>◩</b> Artwork Viewer
        </span>
        {document.getElementById('opening-set') ? (
          <a className="playlists" href="https://fistfulayen.github.io/artwork-viewer/gallery/">
            Playlists ↗
          </a>
        ) : (
          <span className="version">PLAYBACK LAB &nbsp; / &nbsp; 02</span>
        )}
        <button className="diagnose" onClick={() => setDiagnosing(true)}>
          Diagnostics
        </button>
        <button
          className="accent"
          onClick={() => {
            setOpening(!opening);
            setError('');
          }}
        >
          {opening ? 'Close' : 'Open artwork +'}
        </button>
      </header>
      {opening && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            try {
              load(Object.fromEntries(new FormData(e.target)));
            } catch (err) {
              setError(err.message);
            }
          }}
        >
          <label>
            Direct source
            <input autoFocus name="source" placeholder="https://… or ipfs://…" required />
          </label>
          <label>
            Medium
            <select name="type">
              <option value="generative">Web artwork</option>
              <option value="image">Image</option>
              <option value="video">Video</option>
            </select>
          </label>
          <button type="submit">Load</button>
          <label>
            Or open a local playlist
            <input
              type="file"
              accept=".json"
              onChange={async (e) => {
                try {
                  const file = e.target.files[0];
                  if (!file || file.size > 64 * 1024 * 1024) throw Error();
                  load(JSON.parse(await file.text()));
                } catch {
                  setError('Invalid file. Check each source and medium.');
                }
              }}
            />
          </label>
          <button type="button" onClick={() => load({ items: studies })}>
            Run six test cases
          </button>
          {error && <span role="alert">{error}</span>}
        </form>
      )}
      {diagnosing && (
        <Diagnostics
          started={started}
          medium={work.type}
          status={status}
          onClose={() => setDiagnosing(false)}
        />
      )}
      <section className="stage" ref={stage} data-index={position} data-epoch={epoch} data-status={status}>
        <OnChainArtworkViewer
          key={epoch}
          media={{ uri: work.source, type: work.type }}
          transport={!__AUTOMATION__ && work.type !== 'generative' ? mediaTransport : undefined}
          identity={{ ...work.identity, title: work.title }}
          showControls={work.type === 'video'}
          stallTimeoutMs={work.type === 'generative' ? stallMs : Math.min(stallMs, 25000)}
          onEvidence={setStatus}
          onTerminalError={() => setStatus('failed')}
        />
      </section>
      <footer>
        <div className="track">
          <small>
            {String(position + 1).padStart(2, '0')} / {String(tracks.length).padStart(2, '0')} &nbsp; · &nbsp;{' '}
            {work.type === 'generative' ? 'WEB' : work.type}
          </small>
          <h1>{work.title}</h1>
        </div>
        <nav>
          <button aria-label="Previous" onClick={() => step(-1)}>
            ←
          </button>
          <button onClick={() => move(position)}>Restart</button>
          <button aria-label="Next" onClick={() => step(1)}>
            →
          </button>
        </nav>
        <div className="info">
          <output aria-live="polite">{labels[status] || status}</output>
          {!opening && error && <span role="alert">{error}</span>}
          <button
            aria-label="Fullscreen"
            onClick={async () => {
              try {
                await stage.current.requestFullscreen();
                setError('');
              } catch {
                setError('Fullscreen unavailable');
              }
            }}
          >
            ⛶
          </button>
        </div>
      </footer>
    </>
  );
}
createRoot(document.getElementById('root')).render(<Lab />);
