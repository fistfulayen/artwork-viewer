import test from 'node:test';
import assert from 'node:assert/strict';
import { metalEvidence } from '../lab/metal.mjs';
import { audit } from '../lab/runner.mjs';

const gpu = {
  auxAttributes: { glRenderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)' },
  featureStatus: { webgl: 'enabled', webgpu: 'enabled' },
};
const probe = { fast: true, webgl2: true, renderer: 'Apple GPU', adapter: true };

test('Metal requires Apple GPU evidence, enabled WebGL and a working WebGL 2 context', () => {
  assert.equal(metalEvidence(gpu, probe).model, 'Apple M4');
  for (const glRenderer of ['', 'Apple M4', 'ANGLE Metal Apple M4 SwiftShader', 'Mesa llvmpipe']) {
    assert.throws(() => metalEvidence({ ...gpu, auxAttributes: { glRenderer } }, probe), /accelerated/);
  }
  assert.throws(() => metalEvidence({ ...gpu, featureStatus: { webgl: 'unavailable_software' } }, probe));
  assert.throws(() => metalEvidence(gpu, { ...probe, webgl2: false }));
  assert.throws(() => metalEvidence(gpu, { ...probe, renderer: 'SwiftShader' }));
});

test('WebGPU adapter is independent and desktop checks cannot be labeled mobile', async () => {
  assert.equal(metalEvidence(gpu, probe).hardwareAdapter, true);
  assert.equal(metalEvidence(gpu, { ...probe, adapter: false }).hardwareAdapter, false);
  assert.equal(metalEvidence({ ...gpu, featureStatus: { webgl: 'enabled' } }, probe).hardwareAdapter, false);
  await assert.rejects(audit([], { requireMetal: true, mobile: true }), /desktop Chromium/);
  await assert.rejects(audit([], { requireMetal: true, engine: 'webkit' }), /desktop Chromium/);
  if (process.platform !== 'darwin') await assert.rejects(audit([], { requireMetal: true }), /macOS/);
});

test('the frame and the independent adapter probe must both support WebGPU', async () => {
  const { webgpuIssue } = await import('../lab/metal.mjs');
  const verified = { webgpuAvailable: true, hardwareAdapter: true };
  assert.equal(webgpuIssue(true, verified), undefined);
  assert.equal(webgpuIssue(false, verified), 'webgpu-unavailable');
  assert.equal(webgpuIssue(true, { webgpuAvailable: false }), 'webgpu-unavailable');
  assert.equal(webgpuIssue(true, { probeFailed: true }), 'webgpu-unconfirmed');
  assert.equal(webgpuIssue(true, { ...verified, hardwareAdapter: false }), 'webgpu-unconfirmed');
});
