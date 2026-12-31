import { galleryDocument } from './document.mjs';
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { OnChainArtworkViewer } from '../src/viewer';

const { items, title, demo, issues } = JSON.parse(document.getElementById('collection').textContent);
// Capture only the trusted shell before mounting any work. A saved mix never
// copies the source document, the player's DOM, or the rest of the collection.
const shell = {
  css: document.querySelector('style').textContent,
  script: document.currentScript.textContent,
  licenses: document.getElementById('software-licenses').outerHTML,
};
document.title = title + ' · Artwork Viewer';
const all = items.map((_, i) => i);
const labels = { generative: 'Web', image: 'Image', video: 'Video' };
const num = (n) => String(n).padStart(2, '0');
const credit = (item) => item.artist || item.collection || (demo ? 'Playback Lab' : '');
const agentPrompt =
  'Make me a private gallery using https://github.com/fistfulayen/artwork-viewer/blob/v0.4.0/skills/make-art-gallery/SKILL.md. Call it “After Hours”. Give me a local HTML file I can open, shuffle and pick favorites from. My public addresses are …';
function shuffled(indices) {
  const copy = [...indices];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
function download(indices, asGallery) {
  const picked = indices.map((i) => items[i]);
  const data = asGallery
    ? galleryDocument(shell, { title: 'My mix', items: picked, issues: {}, demo: false })
    : JSON.stringify({ items: picked }, null, 2);
  const blob = new Blob([data], { type: asGallery ? 'text/html' : 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = asGallery ? 'my-mix.html' : 'my-mix.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function Sleeve() {
  return (
    <div className="sleeve">
      <div className="imprint">
        <span>AV—04</span>
        <span>STEREO &nbsp; ◉◉</span>
      </div>
      <svg viewBox="0 0 400 260" role="img" aria-label="Two interlocking striped records">
        <defs>
          <clipPath id="crop">
            <rect width="400" height="260" />
          </clipPath>
        </defs>
        <g clipPath="url(#crop)">
          {[0, 1].map((n) => (
            <g key={n} transform={'translate(' + (115 + n * 170) + ' 130)'}>
              <circle r="152" fill={n ? '#151725' : '#ff5534'} />
              {Array.from({ length: 15 }, (_, i) => (
                <circle
                  key={i}
                  r={150 - i * 7.5}
                  stroke={n ? '#f7efda' : '#151725'}
                  strokeWidth={n ? 1.7 : 3}
                  fill="none"
                />
              ))}
              <circle r="43" fill={n ? '#ff5534' : '#f7efda'} />
              <circle r="7" fill="#151725" />
            </g>
          ))}
        </g>
      </svg>
      <h1>{title}</h1>
      <div className="imprint">
        <span>{demo ? 'Sampler' : 'Private collection'}</span>
        <span>
          {num(all.length)} {all.length === 1 ? 'work' : 'works'}
        </span>
      </div>
    </div>
  );
}
function AgentPrompt() {
  const [copied, setCopied] = useState(false);
  const input = useRef(null);
  return (
    <details className="prompt">
      <summary>
        Make one from your wallet <span>↗</span>
      </summary>
      <p>
        Send this to your coding agent with public addresses. No signing. Tezos works directly. Ethereum and
        Base need an Alchemy key in the agent’s environment or a collection export.
      </p>
      <textarea aria-label="Agent prompt" readOnly ref={input} value={agentPrompt} />
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(agentPrompt);
            setCopied(true);
          } catch {
            input.current.select();
          }
        }}
      >
        {copied ? 'Copied' : 'Copy prompt'}
      </button>
    </details>
  );
}
function Player({ queue, start, back, star }) {
  const [pos, setPos] = useState(start);
  const [seconds, setSeconds] = useState(0);
  const [full, setFull] = useState(false);
  const [evidence, setEvidence] = useState('Loading');
  const stage = useRef(null);
  const i = queue[pos],
    item = items[i];
  function step(n) {
    if (queue.length === 1) return;
    setEvidence('Loading');
    setPos((p) => (p + n + queue.length) % queue.length);
  }
  useEffect(() => {
    function key(e) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest('select,input')) return;
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'Escape') full ? setFull(false) : back();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  useEffect(() => {
    if (!seconds || queue.length === 1) return;
    const id = setTimeout(() => step(1), seconds * 1000);
    return () => clearTimeout(id);
  }, [pos, seconds]);
  return (
    <section className="player">
      <header>
        <button onClick={back}>← List</button>
        <small>
          {num(pos + 1)} / {num(queue.length)}
        </small>
        <select
          aria-label="Auto advance"
          value={seconds}
          onChange={(e) => setSeconds(Number(e.target.value))}
        >
          <option value="0">Manual</option>
          <option value="30">30 sec</option>
          <option value="120">2 min</option>
          <option value="600">10 min</option>
        </select>
        <button
          onClick={async () => {
            try {
              await stage.current.requestFullscreen();
            } catch {
              setFull(true);
            }
          }}
        >
          Fullscreen
        </button>
      </header>
      <div className={'screen' + (full ? ' full' : '')} ref={stage}>
        <OnChainArtworkViewer
          key={i}
          media={{ uri: item.source, type: item.type }}
          identity={{ title: item.title, artist: item.artist }}
          posterPolicy="never"
          stallTimeoutMs={90000}
          showControls={item.type === 'video'}
          onEvidence={(e) => setEvidence(e.startsWith('frame') ? 'Frame only' : 'Loaded')}
          onTerminalError={() => setEvidence('Failed')}
        />
        {full && (
          <button className="exit" onClick={() => setFull(false)}>
            Close
          </button>
        )}
      </div>
      <footer>
        <div className="track">
          <strong>{item.title}</strong>
          <small>{[credit(item), evidence].filter(Boolean).join(' · ')}</small>
        </div>
        {star(i)}
        <button aria-label="Previous" disabled={queue.length === 1} onClick={() => step(-1)}>
          ←
        </button>
        <button aria-label="Next" disabled={queue.length === 1} onClick={() => step(1)}>
          →
        </button>
      </footer>
    </section>
  );
}
function Gallery() {
  const [mix, setMix] = useState([]);
  const [only, setOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [play, setPlay] = useState(null);
  const [limit, setLimit] = useState(50);
  function star(i) {
    const liked = mix.includes(i);
    return (
      <button
        className="star"
        aria-label={(liked ? 'Remove from mix: ' : 'Add to mix: ') + items[i].title}
        aria-pressed={liked}
        onClick={() => {
          setMix(liked ? mix.filter((j) => j !== i) : [...mix, i]);
          if (liked && mix.length === 1) setOnly(false);
        }}
      >
        {liked ? '♥' : '♡'}
      </button>
    );
  }
  if (play) return <Player {...play} back={() => setPlay(null)} star={star} />;
  const list = (only ? mix : all).filter((i) => {
    const item = items[i],
      ref = item.provenance?.contract;
    return [
      item.title,
      item.artist,
      item.collection,
      ref?.chain,
      ref?.address,
      ref?.tokenId,
      labels[item.type],
    ]
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase());
  });
  function tab(value) {
    setOnly(value);
    setSearch('');
    setLimit(50);
  }
  return (
    <div className="library">
      <header>
        <span className="brand">◩ &nbsp;Artwork Viewer</span>
        <small>GALLERY &nbsp; / &nbsp; 04</small>
      </header>
      <div className="spread">
        <aside>
          <Sleeve />
          {demo && <AgentPrompt />}
        </aside>
        <section className="index">
          <div className="tabs">
            <button aria-pressed={!only} onClick={() => tab(false)}>
              All works
            </button>
            <button disabled={!mix.length} aria-pressed={only} onClick={() => tab(true)}>
              My mix · {mix.length}
            </button>
            {mix.length > 0 && (
              <button className="save" onClick={() => download(mix, true)}>
                Save gallery ↓
              </button>
            )}
          </div>
          <p>
            {demo
              ? 'Pick a work to play. Tap ♡ to make a mix in the order you want.'
              : 'Anyone can send you a token. Play only trusted works. External hosts can see your IP. Tap ♡ to build a mix.'}
          </p>
          {mix.length > 0 && (
            <p>
              Save your mix before closing, as a gallery or a{' '}
              <button className="json" onClick={() => download(mix, false)}>
                Playback Lab playlist ↓
              </button>
            </p>
          )}
          <div className="actions">
            <button
              className="play"
              disabled={!list.length}
              onClick={() => setPlay({ queue: list, start: 0 })}
            >
              ▶ Play {list.length}
            </button>
            <button disabled={list.length < 2} onClick={() => setPlay({ queue: shuffled(list), start: 0 })}>
              Shuffle
            </button>
            <input
              type="search"
              aria-label="Search works"
              placeholder="Find a work…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setLimit(50);
              }}
            />
          </div>
          {!list.length && <p>No matches. Try an artist, title or medium.</p>}
          {list.slice(0, limit).map((i, n) => {
            const item = items[i],
              ref = item.provenance?.contract;
            return (
              <div className="row" key={i}>
                <button className="pick" onClick={() => setPlay({ queue: list, start: n })}>
                  <small>{num(n + 1)}</small>
                  <span className="track">
                    <strong>{item.title}</strong>
                    <small>
                      {[credit(item), ref && ref.chain + ' #' + ref.tokenId].filter(Boolean).join(' · ')}
                    </small>
                  </span>
                  <small>{labels[item.type]}</small>
                </button>
                {star(i)}
              </div>
            );
          })}
          {limit < list.length && <button onClick={() => setLimit(limit + 50)}>Show more</button>}
          {Object.keys(issues).length > 0 && (
            <details>
              <summary>Skipped records</summary>
              {Object.entries(issues).map(([k, n]) => (
                <p key={k}>
                  {k} · {n}
                </p>
              ))}
            </details>
          )}
        </section>
      </div>
    </div>
  );
}
createRoot(document.getElementById('root')).render(<Gallery />);
