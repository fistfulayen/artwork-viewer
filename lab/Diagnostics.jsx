import React, { useEffect, useRef, useState } from 'react';
import { graphicsProbe } from './metal.mjs';

export const labels = {
  'frame-loaded': 'Frame only',
  'frame-signalled': 'Frame signalled',
  'image-loaded': 'Image loaded',
  'video-loaded': 'Video loaded',
  failed: 'Load failed',
  loading: 'Loading',
};
const yes = (value) => (value === undefined ? 'Unknown' : value ? 'Available' : 'Unavailable');

export function Diagnostics({ status, medium, started, onClose }) {
  const ref = useRef(null);
  const [now, tick] = useState(Date.now);
  const [gpu, setGpu] = useState(null);
  useEffect(() => {
    const opener = document.activeElement;
    ref.current.showModal();
    const timer = setInterval(() => tick(Date.now()), 1000);
    let active = true;
    graphicsProbe()
      .then((result) => {
        if (active)
          setGpu({
            webgl: result.webgl1,
            webgl2: result.webgl2,
            webgpu: result.webgpuAvailable,
            adapter: result.adapter,
            renderer: /swiftshader|llvmpipe|software|lavapipe/i.test(result.renderer)
              ? 'Software'
              : 'Unverified',
          });
      })
      .catch(() => {
        if (active) setGpu({});
      });
    return () => {
      active = false;
      clearInterval(timer);
      // React removes the dialog on close, which can drop focus to the body
      // instead of returning it to the button that opened diagnostics.
      if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected)
        opener.focus();
    };
  }, []);
  const elapsed = Math.max(0, Math.floor((now - started) / 1000));
  const viewport = { width: innerWidth, height: innerHeight, dpr: devicePixelRatio };
  function save() {
    const data = {
      version: '0.2',
      method: 'browser-only',
      medium,
      status,
      elapsed,
      viewport,
      capabilities: gpu,
    };
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    link.download = 'playback-check.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <dialog ref={ref} onClose={onClose} aria-label="Playback diagnostics">
      <div className="dialog-heading">
        <small>Playback Lab / 02</small>
        <button onClick={() => ref.current.close()}>Close</button>
      </div>
      <h2>Playback diagnostics</h2>
      <div className="reading">
        <strong>{labels[status] || status}</strong>
        <time>{elapsed} s</time>
      </div>
      <p>
        {status === 'failed'
          ? 'The viewer could not load this source. Check the original URL and its dependencies.'
          : medium === 'generative'
            ? 'The sandbox keeps scripts isolated. A frame can load even when the artwork fails. Check the drawing, try its controls and watch beyond startup.'
            : medium === 'video'
              ? 'Check that the video advances and test sound deliberately.'
              : 'Check that the image matches the intended edition.'}
      </p>
      <dl>
        {Object.entries({
          Display: viewport.width + ' × ' + viewport.height + ' · ' + viewport.dpr + '×',
          'WebGL / WebGL 2': yes(gpu?.webgl) + ' / ' + yes(gpu?.webgl2),
          'WebGPU adapter': yes(gpu?.webgpu),
          Acceleration: gpu?.renderer || 'Unverified',
        }).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p>
        These checks describe this browser. Use the local harness for frame samples, script errors and
        hardware verification.
      </p>
      <code>node lab/audit.mjs --mobile</code>
      <p>Run after building the checkout. This example tests the two offline works.</p>
      <button className="accent" disabled={!gpu} onClick={save}>
        Download diagnostics ↓
      </button>
      <small className="privacy">Excludes titles, URLs and artwork content</small>
    </dialog>
  );
}
