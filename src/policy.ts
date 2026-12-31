/**
 * Whether a viewer may fall back to a poster / thumbnail stand-in.
 *
 * A poster is never the work. It is a derived, lower-resolution still that an
 * indexer produced from — or alongside — the token's canonical media, and it is
 * carried in fields such as `thumbnail_uri`, `metadata.image`, or a video's
 * `poster` frame. It is useful in a catalog listing, where a grid of stand-ins
 * is understood as an index. It is a misrepresentation on a surface that
 * presents the collection as art, where the only honest options are the
 * canonical full-resolution image, the canonical video, the canonical live
 * renderer — or nothing at all while those are retried.
 */
export type PosterPolicy =
  /** A poster may bridge a slow canonical load and may back a failed source. */
  | 'allow'
  /** Only canonical media may be requested or painted. */
  | 'never';

/**
 * The poster a viewer is permitted to use, given its policy.
 *
 * Resolving to `null` under `never` keeps the whole invariant at one point: no
 * poster candidate list is built, so no poster URL can reach an element's `src`
 * or `poster` attribute, and therefore the browser never requests one. Callers
 * keep passing the poster they know about; the policy — not a URL heuristic and
 * not a deleted field — decides whether it may be used.
 */
export function resolvePolicyPoster(policy: PosterPolicy, poster?: string | null): string | null {
  if (policy === 'never') return null;
  return poster ?? null;
}

// Standalone host policy helpers. Consumers can use these for a catalog or
// custom relay UI. The built-in viewer tracks original and poster independently.
export type OriginalImageFailureAction = 'try-next-source' | 'wait-for-poster' | 'terminal-error';

export function hasProgressiveImagePoster({
  enabled,
  originalUri,
  posterUri,
  posterExhausted,
}: {
  enabled: boolean;
  originalUri: string;
  posterUri?: string;
  posterExhausted: boolean;
}): boolean {
  return Boolean(enabled && posterUri && posterUri !== originalUri && !posterExhausted);
}

export function getOriginalImageFailureAction({
  hasMoreOriginalSources,
  posterAvailable,
}: {
  hasMoreOriginalSources: boolean;
  posterAvailable: boolean;
}): OriginalImageFailureAction {
  if (hasMoreOriginalSources) return 'try-next-source';
  if (posterAvailable) return 'wait-for-poster';
  return 'terminal-error';
}

export function shouldReportExhaustedPoster({
  originalExhausted,
  hasMorePosterSources,
}: {
  originalExhausted: boolean;
  hasMorePosterSources: boolean;
}): boolean {
  return originalExhausted && !hasMorePosterSources;
}

export type StalledMediaAction = 'try-next-source' | 'try-next-poster-source' | 'terminal-error';

/**
 * Decide what to do with a source that has fired neither `load` nor `error`.
 *
 * A hung gateway response (headers delivered, body never finishes) leaves an
 * `<img>`/`<video>`/`<iframe>` pending forever: the element reports no failure,
 * so every error-driven fallback stays dormant and the viewer keeps showing its
 * loading placeholder. The judgement here is purely about *lifecycle evidence* —
 * the absence of any load event — and never about what the artwork looks like,
 * so a legitimately white or minimal work is never discarded by this path.
 */
export function getStalledMediaAction({
  hasMoreOriginalSources,
  hasMorePosterSources,
}: {
  hasMoreOriginalSources: boolean;
  hasMorePosterSources: boolean;
}): StalledMediaAction {
  if (hasMoreOriginalSources) return 'try-next-source';
  if (hasMorePosterSources) return 'try-next-poster-source';
  return 'terminal-error';
}
