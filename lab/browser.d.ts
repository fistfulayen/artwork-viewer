// These functions only exist in the instrumented build of the lab.
interface Window {
  loadPlaylist(data: unknown, budget?: number, relayOrigin?: string): void;
  resolveArtworkUrl(value: string): Promise<string>;
}
interface Navigator {
  gpu?: { requestAdapter(): Promise<unknown> };
}
