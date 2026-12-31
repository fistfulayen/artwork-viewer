import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolvePolicyPoster,
  hasProgressiveImagePoster,
  getOriginalImageFailureAction,
  getStalledMediaAction,
  shouldReportExhaustedPoster,
} from '../dist/policy.js';

test('a host can enable progressive images only with a distinct, available poster', () => {
  const available = { enabled: true, originalUri: '/work', posterUri: '/preview', posterExhausted: false };
  assert(hasProgressiveImagePoster(available));
  for (const change of [
    { enabled: false },
    { posterExhausted: true },
    { posterUri: available.originalUri },
    { posterUri: resolvePolicyPoster('never', available.posterUri) },
  ])
    assert.equal(hasProgressiveImagePoster({ ...available, ...change }), false);
  assert.equal(resolvePolicyPoster('allow', available.posterUri), available.posterUri);
});

test('host fallback policy prefers remaining originals and reports exhaustion only once both sources are gone', () => {
  for (const [original, poster, imageFailure, stall] of [
    [true, true, 'try-next-source', 'try-next-source'],
    [true, false, 'try-next-source', 'try-next-source'],
    [false, true, 'wait-for-poster', 'try-next-poster-source'],
    [false, false, 'terminal-error', 'terminal-error'],
  ]) {
    assert.equal(
      getOriginalImageFailureAction({ hasMoreOriginalSources: original, posterAvailable: poster }),
      imageFailure,
    );
    assert.equal(
      getStalledMediaAction({ hasMoreOriginalSources: original, hasMorePosterSources: poster }),
      stall,
    );
    assert.equal(
      shouldReportExhaustedPoster({ originalExhausted: !original, hasMorePosterSources: poster }),
      !original && !poster,
    );
  }
});
