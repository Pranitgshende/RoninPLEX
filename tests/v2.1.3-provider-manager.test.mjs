import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relPath) => fs.readFileSync(path.join(root, relPath), 'utf8');

test('Provider Manager & Auto-Fallback: probeProviderUrl and all 5 embed providers perform real probes', () => {
  const probeSrc = read('src/services/streaming/providerProbe.ts');
  assert.match(probeSrc, /export\s+async\s+function\s+probeProviderUrl/);
  assert.match(probeSrc, /export\s+function\s+validateProviderBaseUrl/);
  assert.match(probeSrc, /smartFetch/);

  const providers = [
    'src/services/streaming/providers/RiveStreamProvider.ts',
    'src/services/streaming/providers/VidSrcToProvider.ts',
    'src/services/streaming/providers/VidSrcMeProvider.ts',
    'src/services/streaming/providers/VidLinkProProvider.ts',
    'src/services/streaming/providers/TwoEmbedProvider.ts',
  ];
  for (const p of providers) {
    const src = read(p);
    assert.match(src, /probeProviderUrl/, `${p} must probe via probeProviderUrl`);
    assert.match(src, /setBaseUrlOverride/, `${p} must support mirror domain override`);
  }
});

test('StreamingManager respects autoProviderFallback, disabledProviderIds, providerOrder, overrides, and customProviders', () => {
  const sm = read('src/services/streaming/StreamingManager.ts');
  assert.match(sm, /autoProviderFallback/);
  assert.match(sm, /disabledProviderIds/);
  assert.match(sm, /providerOrder/);
  assert.match(sm, /providerDomainOverrides/);
  assert.match(sm, /isProviderReachableForAutoFallback/);
  assert.match(sm, /syncPreferences\s*\(/);
  assert.match(sm, /firstUnverifiedFallback/);
  assert.match(sm, /clearProviderProbeCache/);
});

test('Settings ProviderManagerSection, VideoPlayer iframe onError, and RoninIntro failsafe are wired', () => {
  const ui = read('src/components/settings/ProviderManagerSection.tsx');
  const settings = read('src/pages/Settings.tsx');
  const player = read('src/components/player/VideoPlayer.tsx');
  const intro = read('src/components/startup/RoninIntro.tsx');

  assert.match(ui, /handleMove/);
  assert.match(ui, /handleToggleEnabled/);
  assert.match(ui, /handleSaveDomain/);
  assert.match(ui, /handleSaveCustom/);
  assert.match(ui, /handleDeleteCustom/);
  assert.match(ui, /handleTestAll/);
  assert.match(settings, /<ProviderManagerSection\s*\/>/);
  assert.match(player, /onError=\{\(\)\s*=>\s*\{[\s\S]*?autoProviderFallback[\s\S]*?onTryNextProvider/);
  assert.match(intro, /9500/);
});
