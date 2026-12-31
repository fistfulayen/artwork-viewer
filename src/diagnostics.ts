/** Measured in a separate context. A capability alone cannot qualify a work. */
export interface GraphicsCapabilities {
  acceleration: 'hardware' | 'software' | 'unknown';
  renderer?: string;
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
  evidence: string;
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
