/** Measured in a separate context. A capability alone cannot qualify a work. */
export interface GraphicsCapabilities {
  acceleration: 'hardware' | 'software' | 'unknown';
  renderer?: string;
  webgl?: string;
  webgpu?: string;
  model?: string;
  webgl1?: boolean;
  webgl2?: boolean;
  webgpuAvailable?: boolean;
  hardwareAdapter?: boolean;
  probeFailed?: boolean;
}
export interface PlaybackObservation {
  index: number;
  phase: 'cold' | 'sequence';
  cycle: number;
  result:
    | 'image-loaded'
    | 'motion-observed'
    | 'inspect-still-or-interactive'
    | 'recorded-media'
    | 'inspect-image-sequence'
    | 'inspect-embedded-media'
    | 'failed'
    | 'inconclusive'
    | 'not-run';
  evidence:
    | 'not-run'
    | 'hardware-requirement'
    | 'failure'
    | 'inconclusive'
    | 'inspect-sequence'
    | 'recorded-media-hint'
    | 'image-loaded'
    | 'motion-observed'
    | 'motion-across-interval'
    | 'interaction-untested'
    | 'rendered-surface';
  /** Unvisited slots only have identity, phase, result, evidence and issues. */
  type?: 'generative' | 'image' | 'video';
  profile?: 'standard' | 'slow' | 'sequence' | 'audio' | 'interactive' | 'gpu';
  samples?: number;
  timing?: { settle: number; interval: number; deadline: number };
  diagnostics?: { category: string; name: string; line?: number; column?: number }[];
  http?: number;
  signal?: 'image-loaded' | 'video-loaded' | 'frame-loaded' | 'frame-signalled' | 'failed';
  loadMs?: number;
  recorded?: boolean;
  numberedImages?: boolean;
  surface?: number;
  nonuniform?: boolean;
  webgpuExposed?: boolean;
  interruptedAt?: 'load' | 'inspect' | 'gesture' | 'sample';
  issues: string[];
  sourceHash?: string;
  transportHash?: string;
  changes?: number[];
  observedMs?: number;
  durationMs?: number;
  gesture?: 'tap' | 'move' | 'click';
  audio?: 'gesture-sent' | 'media-playing' | 'context-running';
  advanced?: boolean;
  detached?: boolean;
}
export interface PlaybackReport {
  schema: 2;
  engine: 'chromium' | 'webkit';
  version: string;
  os: string;
  display: 'headless-desktop' | 'headed-desktop' | 'emulated-mobile';
  mobile: boolean;
  viewport: { width: number; height: number };
  dpr: number;
  checkedAt: string;
  durationMs: number;
  cycles: number;
  /** A failed closing probe invalidates a hardware run while preserving its evidence. */
  failure?: 'hardware-verification-failed' | 'session-error';
  metal?: { start: GraphicsCapabilities; end: GraphicsCapabilities };
  graphics: { start: GraphicsCapabilities; end: GraphicsCapabilities; stableHardware: boolean };
  transitions: {
    from?: number;
    to?: number;
    cycle?: number;
    issue: string;
    attribution: 'outgoing' | 'ambiguous';
  }[];
  rows: PlaybackObservation[];
  repeatedMotion: number[];
}
