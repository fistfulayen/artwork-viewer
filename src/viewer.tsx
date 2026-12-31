'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ExternalLink, Maximize, Pause, Play, RefreshCw, Volume2, VolumeX } from 'lucide-react';
import { sourceCandidates as candidates, type Transport, type Medium } from './source';
import {
  getOriginalImageFailureAction,
  getStalledMediaAction,
  hasProgressiveImagePoster,
  shouldReportExhaustedPoster,
  resolvePolicyPoster,
  type PosterPolicy,
} from './policy';

export type OnChainArtworkMediaType = Medium;
export type Evidence = 'frame-loaded' | 'frame-signalled' | 'image-loaded' | 'video-loaded' | 'poster-loaded';

export interface OnChainArtworkMedia {
  type: OnChainArtworkMediaType;
  uri: string;
  poster?: string | null;
  /** Keep token-specific paths and query parameters byte-for-byte for a directly playable source. */
  exactSource?: boolean;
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
  /**
   * Whether this surface may show the media's poster at all. Under `never` the
   * poster is dropped before any candidate list is built, so it is neither
   * painted nor requested. Defaults to
   * never. A gallery may explicitly opt into progressive loading.
   */
  posterPolicy?: PosterPolicy;
  /**
   * Opt-in deadline, in milliseconds, for a source to fire either `load` or
   * `error`. A source that does neither has stalled and is silently invisible,
   * so unattended surfaces (`/screen`) set this to walk the remaining sources
   * and eventually report a terminal error. Left unset — as on the artwork
   * pages — no watchdog runs and the lifecycle is unchanged.
   */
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
          <RefreshCw size={14} />
          Retry original
        </button>
      </div>
    </div>
  );
}

function LoadingPlane({ active }: { active: boolean }) {
  if (!active) return null;

  return (
    <motion.div
      className="av-loading"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
    >
      <div className="av-placeholder">
        <motion.div
          className="av-absolute"
          style={{
            background:
              'linear-gradient(110deg, transparent 30%, rgba(255,255,255,0.42) 50%, transparent 70%)',
            backgroundSize: '200% 100%',
          }}
          animate={{ backgroundPosition: ['-100% 0%', '200% 0%'] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'linear', repeatDelay: 0.5 }}
        />
        <div className="av-shade" />
      </div>
    </motion.div>
  );
}

// Replacing the token or its source retires all pending events, timers and media.
export function OnChainArtworkViewer(props: OnChainArtworkViewerProps) {
  const { media, identity } = props;
  const key = JSON.stringify([
    identity?.chain,
    identity?.contract,
    identity?.tokenId,
    media.type,
    media.uri,
    media.exactSource,
    props.posterPolicy,
    media.poster,
  ]);
  return <Surface key={key} {...props} />;
}

function Surface({
  transport,
  allowPopups = false,
  onEvidence,
  media,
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
  posterPolicy = 'never',
  stallTimeoutMs,
}: OnChainArtworkViewerProps) {
  const [cacheKey, setCacheKey] = useState(0);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [imagePosterLoaded, setImagePosterLoaded] = useState(false);
  const [imagePosterError, setImagePosterError] = useState(false);
  const [posterSourceIndex, setPosterSourceIndex] = useState(0);
  const [videoLoaded, setVideoLoaded] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [iframeError, setIframeError] = useState(false);
  const [isVideoMuted, setIsVideoMuted] = useState(mutedVideo);
  const [isVideoPlaying, setIsVideoPlaying] = useState(autoplayVideo);
  const [sourceIndex, setSourceIndex] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const readyReportedRef = useRef(false);
  const errorReportedRef = useRef(false);

  // The single point where the poster invariant is enforced. Everything below
  // reads `permittedPoster`, so a `never` policy leaves no path — candidate
  // list, `<video poster>`, progressive `<img>` — by which a poster URL could
  // be painted or fetched.
  const permittedPoster = resolvePolicyPoster(posterPolicy, media.poster);
  const proxySourceThroughSameOrigin = Boolean(
    progressiveImagePoster && media.type === 'image' && !permittedPoster,
  );
  const sourceCandidates = useMemo(
    () => candidates(media.uri, transport, proxySourceThroughSameOrigin, media.exactSource),
    [media.uri, media.exactSource, proxySourceThroughSameOrigin, transport],
  );
  const mediaUri = sourceCandidates[sourceIndex] || sourceCandidates[0] || '';
  const posterSourceCandidates = useMemo(
    () => (permittedPoster ? candidates(permittedPoster, transport, progressiveImagePoster) : []),
    [permittedPoster, progressiveImagePoster, transport],
  );
  const posterUri = posterSourceCandidates[posterSourceIndex];
  const effectiveType = media.type;
  const imagePosterAvailable = hasProgressiveImagePoster({
    enabled: progressiveImagePoster,
    originalUri: mediaUri,
    posterUri,
    posterExhausted: imagePosterError,
  });
  const objectFit = fit === 'cover' ? 'av-cover' : 'av-contain';
  const artLabel = labelFor(identity);
  const handshake = effectiveType === 'generative' ? transport?.frameHandshake?.(mediaUri) : undefined;

  useEffect(() => {
    if (!mediaUri && !errorReportedRef.current) {
      errorReportedRef.current = true;
      onTerminalError?.();
    }
  }, [mediaUri, onTerminalError]);

  useEffect(() => {
    if (effectiveType !== 'video' || !videoRef.current) return;

    videoRef.current.muted = isVideoMuted;
    if (isVideoPlaying) {
      videoRef.current.play().catch(() => setIsVideoPlaying(false));
    } else {
      videoRef.current.pause();
    }
  }, [effectiveType, isVideoMuted, isVideoPlaying, mediaUri]);

  useEffect(() => {
    if (
      shouldReportExhaustedPoster({
        originalExhausted: imageError,
        hasMorePosterSources: !imagePosterError,
      }) &&
      !errorReportedRef.current
    ) {
      errorReportedRef.current = true;
      onTerminalError?.();
    }
  }, [imageError, imagePosterError, onTerminalError]);

  // Held in a ref so a parent re-render that passes a fresh callback identity
  // cannot restart — and therefore indefinitely postpone — the stall watchdog.
  const terminalErrorRef = useRef(onTerminalError);
  useEffect(() => {
    terminalErrorRef.current = onTerminalError;
  }, [onTerminalError]);

  useEffect(() => {
    if (!handshake) return;

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== 'null' || event.source !== iframeRef.current?.contentWindow) return;
      if (!event.data || event.data.type !== handshake.ready) return;
      setIframeLoaded(true);
      if (readyReportedRef.current) return;
      readyReportedRef.current = true;
      onEvidence?.('frame-signalled');
      onReady?.();
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onReady, onEvidence, handshake, mediaUri]);

  useEffect(() => {
    if (!stallTimeoutMs || stallTimeoutMs <= 0) return;

    const timer = setTimeout(() => {
      // Read at fire time: a source that has since painted or failed already
      // left the watchdog's scope. Only a source with no lifecycle evidence at
      // all is treated as stalled.
      if (readyReportedRef.current || errorReportedRef.current) return;

      const action = getStalledMediaAction({
        hasMoreOriginalSources: sourceIndex < sourceCandidates.length - 1,
        hasMorePosterSources: imagePosterAvailable && posterSourceIndex < posterSourceCandidates.length - 1,
      });

      if (action === 'try-next-source') {
        setSourceIndex((value) => value + 1);
        setImageLoaded(false);
        setVideoLoaded(false);
        setIframeLoaded(false);
        return;
      }

      if (action === 'try-next-poster-source') {
        setPosterSourceIndex((value) => value + 1);
        setImagePosterLoaded(false);
        return;
      }

      // Every source is exhausted. Mark the media failed so the viewer stops
      // showing a loading placeholder that will never resolve, and report the
      // terminal error so the caller can recover or retry the selected work.
      errorReportedRef.current = true;
      if (effectiveType === 'generative') {
        setIframeError(true);
      } else if (effectiveType === 'video') {
        setVideoError(true);
      } else {
        setImagePosterError(true);
        setImageError(true);
      }
      terminalErrorRef.current?.();
    }, stallTimeoutMs);

    return () => clearTimeout(timer);
  }, [
    stallTimeoutMs,
    effectiveType,
    mediaUri,
    posterUri,
    sourceIndex,
    cacheKey,
    sourceCandidates.length,
    imagePosterAvailable,
    posterSourceIndex,
    posterSourceCandidates.length,
  ]);

  const retryOriginal = () => {
    setImageError(false);
    setImagePosterLoaded(false);
    setImagePosterError(false);
    setPosterSourceIndex(0);
    setVideoError(false);
    setIframeError(false);
    setImageLoaded(false);
    setVideoLoaded(false);
    setIframeLoaded(false);
    setSourceIndex(0);
    setCacheKey((value) => value + 1);
    readyReportedRef.current = false;
    errorReportedRef.current = false;
  };

  const failOrTryNextSource = (setError: (value: boolean) => void) => {
    if (sourceIndex < sourceCandidates.length - 1) {
      setSourceIndex((value) => value + 1);
      setImageLoaded(false);
      setVideoLoaded(false);
      setIframeLoaded(false);
      return;
    }

    setError(true);
    if (!errorReportedRef.current) {
      errorReportedRef.current = true;
      onTerminalError?.();
    }
  };

  const reportReady = (signal: Evidence) => {
    if (readyReportedRef.current) return;
    readyReportedRef.current = true;
    onEvidence?.(signal);
    onReady?.();
  };

  const requestFullscreen = () => {
    const node =
      effectiveType === 'generative'
        ? iframeRef.current
        : effectiveType === 'video'
          ? videoRef.current
          : imageRef.current;
    node?.requestFullscreen?.();
  };

  const openOriginal = () => {
    if (!/^https?:/i.test(mediaUri)) return;
    window.open(mediaUri, '_blank', 'noopener,noreferrer');
  };

  const renderMedia = () => {
    if (!mediaUri) {
      return <ViewerError identity={identity} message="Missing artwork source" onRetry={retryOriginal} />;
    }

    if (effectiveType === 'generative') {
      if (iframeError) {
        return (
          <ViewerError identity={identity} message="Unable to load live render" onRetry={retryOriginal} />
        );
      }

      return (
        <div className="av-stage">
          <iframe
            key={`${mediaUri}-${cacheKey}`}
            ref={iframeRef}
            src={mediaUri}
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
            onLoad={() => {
              if (handshake) {
                iframeRef.current?.contentWindow?.postMessage({ type: handshake.request }, '*');
                return;
              }
              setIframeLoaded(true);
              reportReady('frame-loaded');
            }}
            onError={() => failOrTryNextSource(setIframeError)}
          />

          {showControls && iframeLoaded ? (
            <div className="av-controls">
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  requestFullscreen();
                }}
                className="av-icon"
                aria-label="View live artwork fullscreen"
              >
                <Maximize size={16} />
              </button>
              {/^https?:/i.test(mediaUri) && (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    openOriginal();
                  }}
                  className="av-icon"
                  aria-label="Open original live artwork source"
                >
                  <ExternalLink size={16} />
                </button>
              )}
            </div>
          ) : null}
        </div>
      );
    }

    if (effectiveType === 'video') {
      if (videoError) {
        return (
          <ViewerError identity={identity} message="Unable to play original video" onRetry={retryOriginal} />
        );
      }

      return (
        <div className="av-stage">
          <LoadingPlane active={!videoLoaded} />
          <motion.video
            key={cacheKey + '/' + mediaUri}
            ref={videoRef}
            src={mediaUri}
            poster={posterUri}
            className={'av-fill ' + objectFit}
            loop
            muted={isVideoMuted}
            autoPlay={isVideoPlaying}
            controls={false}
            playsInline
            onCanPlay={() => {
              setVideoLoaded(true);
              reportReady('video-loaded');
            }}
            onLoadedData={() => {
              setVideoLoaded(true);
              reportReady('video-loaded');
            }}
            onError={() => failOrTryNextSource(setVideoError)}
            initial={{ opacity: 0 }}
            animate={{ opacity: videoLoaded ? 1 : 0 }}
            transition={{ duration: 0.35 }}
          />

          {showControls && videoLoaded ? (
            <div className="av-controls av-video">
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  setIsVideoPlaying((value) => !value);
                }}
                className="av-icon"
                aria-label={isVideoPlaying ? 'Pause video' : 'Play video'}
              >
                {isVideoPlaying ? <Pause size={16} /> : <Play size={16} />}
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  setIsVideoMuted((value) => !value);
                }}
                className="av-icon"
                aria-label={isVideoMuted ? 'Unmute video' : 'Mute video'}
              >
                {isVideoMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  requestFullscreen();
                }}
                className="av-icon"
                aria-label="View video fullscreen"
              >
                <Maximize size={16} />
              </button>
              {/^https?:/i.test(mediaUri) && (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    openOriginal();
                  }}
                  className="av-icon"
                  aria-label="Open original video source"
                >
                  <ExternalLink size={16} />
                </button>
              )}
            </div>
          ) : null}
        </div>
      );
    }

    if (imageError && !imagePosterLoaded && !imagePosterAvailable) {
      return (
        <ViewerError identity={identity} message="Unable to load original image" onRetry={retryOriginal} />
      );
    }

    return (
      <div className="av-stage">
        <LoadingPlane active={!imageLoaded && !imagePosterLoaded} />
        {imagePosterAvailable ? (
          <motion.img
            src={posterUri}
            alt=""
            aria-hidden="true"
            className={'av-fill av-absolute ' + objectFit}
            onLoad={() => {
              setImagePosterLoaded(true);
              reportReady('poster-loaded');
            }}
            onError={() => {
              const hasMorePosterSources = posterSourceIndex < posterSourceCandidates.length - 1;
              if (hasMorePosterSources) {
                setPosterSourceIndex((value) => value + 1);
                setImagePosterLoaded(false);
              } else {
                setImagePosterError(true);
              }
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: imagePosterLoaded ? 1 : 0 }}
            transition={{ duration: 0.2 }}
          />
        ) : null}
        <motion.img
          key={cacheKey + '/' + mediaUri}
          ref={imageRef}
          src={mediaUri}
          referrerPolicy="no-referrer"
          alt={artLabel}
          className={'av-fill av-absolute ' + objectFit}
          onLoad={() => {
            setImageLoaded(true);
            reportReady('image-loaded');
          }}
          onError={() => {
            const action = getOriginalImageFailureAction({
              hasMoreOriginalSources: sourceIndex < sourceCandidates.length - 1,
              posterAvailable: imagePosterAvailable,
            });
            if (action === 'try-next-source' || action === 'terminal-error') {
              failOrTryNextSource(setImageError);
            } else {
              setImageError(true);
            }
          }}
          initial={{ opacity: 0 }}
          animate={{ opacity: imageLoaded ? 1 : 0 }}
          transition={{ duration: 0.35 }}
        />
        {showControls && imageLoaded ? (
          <div className="av-controls">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                requestFullscreen();
              }}
              className="av-icon"
              aria-label="View image fullscreen"
            >
              <Maximize size={16} />
            </button>
            {/^https?:/i.test(mediaUri) && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  openOriginal();
                }}
                className="av-icon"
                aria-label="Open original image source"
              >
                <ExternalLink size={16} />
              </button>
            )}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <motion.div
      className={['av-viewer', onClick && 'av-link', className].filter(Boolean).join(' ')}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.35 }}
      onClick={onClick}
      data-onchain-art-viewer
      data-media-type={effectiveType}
      data-chain={identity?.chain || undefined}
      data-contract={identity?.contract || undefined}
      data-token-id={identity?.tokenId || undefined}
    >
      {renderMedia()}
    </motion.div>
  );
}

export type {GraphicsCapabilities,PlaybackObservation,PlaybackReport} from './diagnostics';
