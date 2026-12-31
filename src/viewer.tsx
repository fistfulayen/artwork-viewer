'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { sourceCandidates as candidates, type Transport, type Medium } from './source.ts';
import { useFrameSource } from './use-frame.ts';
import { resolvePolicyPoster, type PosterPolicy } from './policy.ts';

export type OnChainArtworkMediaType = Medium;
export type Evidence = 'frame-loaded' | 'frame-signalled' | 'image-loaded' | 'video-loaded' | 'poster-loaded';

export interface OnChainArtworkMedia {
  type: OnChainArtworkMediaType;
  uri: string;
  poster?: string | null;
  /** Keep token-specific paths and query parameters byte-for-byte for a directly playable source. */
  exactSource?: boolean;
  /** @deprecated Ignored. Artwork always runs in an opaque sandbox. */
  sandbox?: {
    allow?: string[];
    allowSameOrigin?: boolean;
  };
}

export interface OnChainArtworkIdentity {
  title?: string | null;
  artist?: string | null;
  chain?: string | null;
  contract?: string | null;
  tokenId?: string | null;
}

export interface OnChainArtworkViewerProps {
  media: OnChainArtworkMedia;
  /** Trusted host settings. These are never read from artwork metadata. */
  transport?: Transport;
  allowPopups?: boolean;
  onEvidence?: (evidence: Evidence) => void;
  identity?: OnChainArtworkIdentity;
  className?: string;
  onClick?: () => void;
  autoplayVideo?: boolean;
  mutedVideo?: boolean;
  fit?: 'contain' | 'cover';
  showControls?: boolean;
  onReady?: () => void;
  onTerminalError?: () => void;
  progressiveImagePoster?: boolean;
  /** Defaults to never. A permitted poster cannot signal original readiness. */
  posterPolicy?: PosterPolicy;
  /** Time allowed per source attempt in milliseconds. Omit for no timeout. */
  stallTimeoutMs?: number;
}

function labelFor(identity?: OnChainArtworkIdentity): string {
  const title = identity?.title || 'Artwork';
  const artist = identity?.artist ? ` by ${identity.artist}` : '';
  return `${title}${artist}`;
}

function ViewerError({
  identity,
  message,
  onRetry,
}: {
  identity?: OnChainArtworkIdentity;
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="av-failure">
      <div className="av-message">
        <p className="av-heading">{message}</p>
        <p className="av-caption">{labelFor(identity)}</p>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onRetry();
          }}
          className="av-retry"
        >
          <Icon name="retry" />
          Retry original
        </button>
      </div>
    </div>
  );
}

const paths = {
  retry: 'M3 4v5h5 M3 9a9 9 0 1 1 0 6',
  fullscreen: 'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',
  external: 'M10 4H4v16h16v-6 M13 3h8v8 M21 3 10 14',
  pause: 'M8 5v14 M16 5v14',
  play: 'M6 4v16l13-8Z',
  sound: 'M3 9h4l5-4v14l-5-4H3Z M16 9q3 3 0 6 M19 6q6 6 0 12',
  muted: 'M3 9h4l5-4v14l-5-4H3Z M16 9l6 6 M22 9l-6 6',
};
function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

function Control({ label, icon, action }: { label: string; icon: keyof typeof paths; action: () => void }) {
  return (
    <button
      type="button"
      className="av-icon"
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        action();
      }}
    >
      <Icon name={icon} />
    </button>
  );
}

const descriptions = { generative: 'live artwork', image: 'image', video: 'video' };
const failures = {
  generative: 'Unable to load live render',
  video: 'Unable to play original video',
  image: 'Unable to load original image',
};

// A change in the resolved sources, even for the same token, retires the
// previous elements, timers and evidence. Callback identity is irrelevant.
export function OnChainArtworkViewer(props: OnChainArtworkViewerProps) {
  const { media, identity, transport, progressiveImagePoster = false, posterPolicy = 'never' } = props;
  const poster = resolvePolicyPoster(posterPolicy, media.poster);
  const proxy = progressiveImagePoster && media.type === 'image' && !poster;
  const sources = useMemo(
    () => candidates(media.uri, transport, proxy, media.exactSource),
    [media.uri, media.exactSource, transport, proxy],
  );
  const posters = useMemo(
    () => (poster ? candidates(poster, transport, progressiveImagePoster) : []),
    [poster, transport, progressiveImagePoster],
  );
  const key = JSON.stringify([
    identity?.chain,
    identity?.contract,
    identity?.tokenId,
    media.type,
    media.uri,
    sources,
    posters,
    props.allowPopups,
  ]);
  return <Surface key={key} {...props} sources={sources} posters={posters} />;
}

// Each candidate has one deadline. A poster runs independently, so it
// cannot stop the original's watchdog or suppress its eventual signal.
function useSources(sources: string[], timeout?: number) {
  const [index, select] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const uri = sources[index];
  const advance = () => {
    setLoaded(false);
    select(index + 1);
  };
  useEffect(() => {
    if (!uri || loaded || !timeout || timeout <= 0) return;
    const timer = setTimeout(() => select(index + 1), timeout);
    return () => clearTimeout(timer);
  }, [uri, loaded, timeout, index]);
  return { uri, loaded, advance, ready: () => setLoaded(true) };
}

type SurfaceProps = OnChainArtworkViewerProps & { sources: string[]; posters: string[] };

function Surface(props: SurfaceProps) {
  const [attempt, retry] = useState(0);
  return <Attempt key={attempt} {...props} retry={() => retry((n) => n + 1)} />;
}

// During hydration only the server snapshot is allowed to match the initial DOM.
// Mount a live frame once, after its load observer can see the first navigation.
const subscribe = () => () => {};
const client = () => true;
const server = () => false;

function Attempt({
  sources,
  posters,
  retry,
  transport,
  allowPopups = false,
  onEvidence,
  media: { type },
  identity,
  className,
  onClick,
  autoplayVideo = true,
  mutedVideo = true,
  fit = 'contain',
  showControls = true,
  onReady,
  onTerminalError,
  progressiveImagePoster = false,
  stallTimeoutMs,
}: SurfaceProps & { retry: () => void }) {
  const canMountFrame = useSyncExternalStore(subscribe, client, server);
  const original = useSources(sources, stallTimeoutMs);
  const poster = useSources(posters, type === 'image' && progressiveImagePoster ? stallTimeoutMs : undefined);
  const { uri, loaded } = original;
  const frameUri = useFrameSource(type === 'generative' ? uri : undefined);
  const [muted, setMuted] = useState(mutedVideo);
  const [playing, setPlaying] = useState(autoplayVideo);
  const video = useRef<HTMLVideoElement>(null);
  const iframe = useRef<HTMLIFrameElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const preview = useRef<HTMLImageElement>(null);
  const readyReported = useRef(false);
  const errorReported = useRef(false);
  const artLabel = labelFor(identity);
  const fitClass = fit === 'cover' ? 'av-cover' : 'av-contain';
  const showPoster = type === 'image' && progressiveImagePoster && poster.uri && poster.uri !== uri;
  const handshake = type === 'generative' && uri ? transport?.frameHandshake?.(uri) : undefined;

  useEffect(() => {
    if (!uri && !errorReported.current) {
      errorReported.current = true;
      onTerminalError?.();
    }
  }, [uri, onTerminalError]);

  const posterReported = useRef(false);
  function posterReady() {
    poster.ready();
    if (posterReported.current || readyReported.current) return;
    posterReported.current = true;
    onEvidence?.('poster-loaded');
  }

  function ready(signal: Evidence) {
    original.ready();
    if (readyReported.current) return;
    readyReported.current = true;
    onEvidence?.(signal);
    onReady?.();
  }

  // Inline host callbacks can change without restarting the frame protocol.
  const signalReady = useRef(ready);
  useEffect(() => {
    signalReady.current = ready;
  });

  useEffect(() => {
    // Server-rendered resources can finish before React subscribes.
    let active = true;
    function recover(node: typeof image, success: () => void, failure: () => void) {
      const element = node.current;
      if (!element?.complete) return;
      if (element.naturalWidth) {
        success();
        return;
      }
      // A valid SVG may have no intrinsic width.
      element.decode().then(
        () => {
          if (active && node.current === element) success();
        },
        () => {
          if (active && node.current === element) failure();
        },
      );
    }
    recover(image, () => signalReady.current('image-loaded'), original.advance);
    const movie = video.current;
    if (movie?.error) original.advance();
    else if (movie && movie.readyState >= movie.HAVE_CURRENT_DATA) ready('video-loaded');
    recover(preview, posterReady, poster.advance);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!canMountFrame || !handshake || loaded) return;
    const frame = iframe.current?.contentWindow;
    if (!frame) return;
    const receive = (event: MessageEvent) => {
      if (event.origin !== 'null' || event.source !== frame || event.data?.type !== handshake.ready) return;
      signalReady.current('frame-signalled');
    };
    window.addEventListener('message', receive);
    // Also request after subscription in case a cached document already loaded.
    frame.postMessage({ type: handshake.request }, '*');
    return () => window.removeEventListener('message', receive);
  }, [frameUri, loaded, canMountFrame, handshake?.ready, handshake?.request]);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    element.muted = muted;
    if (!playing) {
      element.pause();
      return;
    }
    let retired = false;
    element.play().catch(() => {
      if (!retired && !element.error) setPlaying(false);
    });
    return () => {
      retired = true;
    };
  }, [uri, muted, playing]);

  function fullscreen() {
    const element = iframe.current ?? video.current ?? image.current;
    element?.requestFullscreen?.().catch(() => {});
  }

  function renderMedia() {
    if (!uri) {
      return (
        <ViewerError
          identity={identity}
          message={sources.length ? failures[type] : 'Missing artwork source'}
          onRetry={retry}
        />
      );
    }
    const label = descriptions[type];
    return (
      <div className="av-stage">
        {type !== 'generative' && !loaded && !(showPoster && poster.loaded) && (
          <div className="av-loading" aria-hidden="true">
            <div className="av-placeholder" />
          </div>
        )}
        {type === 'generative' && canMountFrame && frameUri && (
          <iframe
            key={uri}
            ref={iframe}
            src={frameUri}
            referrerPolicy="no-referrer"
            className="av-fill"
            sandbox={
              allowPopups
                ? 'allow-scripts allow-pointer-lock allow-popups'
                : 'allow-scripts allow-pointer-lock'
            }
            allow="autoplay; fullscreen"
            allowFullScreen
            title={artLabel}
            loading="eager"
            onLoad={(event) => {
              if (handshake) event.currentTarget.contentWindow?.postMessage({ type: handshake.request }, '*');
              else ready('frame-loaded');
            }}
            onError={original.advance}
          />
        )}
        {type === 'video' && (
          <video
            key={uri}
            ref={video}
            src={uri}
            poster={poster.uri}
            className={'av-fill ' + fitClass}
            loop
            muted={muted}
            autoPlay={playing}
            playsInline
            onCanPlay={() => ready('video-loaded')}
            onLoadedData={() => ready('video-loaded')}
            onError={original.advance}
          />
        )}
        {showPoster && (
          <img
            ref={preview}
            key={'poster/' + poster.uri}
            src={poster.uri}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className={'av-fill av-absolute ' + fitClass}
            onLoad={posterReady}
            onError={poster.advance}
          />
        )}
        {type === 'image' && uri && (
          <img
            key={uri}
            ref={image}
            src={uri}
            referrerPolicy="no-referrer"
            alt={artLabel}
            className={'av-fill av-absolute ' + fitClass}
            style={{ opacity: loaded ? 1 : 0 }}
            onLoad={() => ready('image-loaded')}
            onError={original.advance}
          />
        )}
        {showControls && loaded && (
          <div className={type === 'video' ? 'av-controls av-video' : 'av-controls'}>
            {type === 'video' && (
              <>
                <Control
                  label={playing ? 'Pause video' : 'Play video'}
                  icon={playing ? 'pause' : 'play'}
                  action={() => setPlaying((v) => !v)}
                />
                <Control
                  label={muted ? 'Unmute video' : 'Mute video'}
                  icon={muted ? 'muted' : 'sound'}
                  action={() => setMuted((v) => !v)}
                />
              </>
            )}
            <Control label={'View ' + label + ' fullscreen'} icon="fullscreen" action={fullscreen} />
            {/^https?:/i.test(uri) && (
              <Control
                label={'Open original ' + label + ' source'}
                icon="external"
                action={() => window.open(uri, '_blank', 'noopener,noreferrer')}
              />
            )}
          </div>
        )}
      </div>
    );
  }
  return (
    <div
      className={['av-viewer', onClick && 'av-link', className].filter(Boolean).join(' ')}
      onClick={onClick}
      data-onchain-art-viewer
      data-media-type={type}
      data-chain={identity?.chain || undefined}
      data-contract={identity?.contract || undefined}
      data-token-id={identity?.tokenId || undefined}
    >
      {renderMedia()}
    </div>
  );
}
export type { GraphicsCapabilities, PlaybackObservation, PlaybackReport } from './diagnostics.ts';
