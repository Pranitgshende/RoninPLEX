import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relPath) => fs.readFileSync(path.join(root, relPath), 'utf8');

test('Phase 2 DoH: Rust dns.rs defines RFC 8484 resolver, presets, WebView2 sync, and IPC handlers', () => {
  const dnsRs = read('src-tauri/src/dns.rs');
  const libRs = read('src-tauri/src/lib.rs');
  const dlRs = read('src-tauri/src/download.rs');

  for (const id of ['system', 'cloudflare', 'cloudflare-security', 'google', 'quad9', 'adguard', 'controld', 'opendns', 'mullvad', 'cleanbrowsing', 'custom']) {
    assert.match(dnsRs, new RegExp(`id:\\s*"${id}"`), `Missing DoH provider ${id}`);
  }
  assert.match(dnsRs, /application\/dns-message/);
  assert.match(dnsRs, /resolve_to_addrs/);
  assert.match(dnsRs, /impl Resolve for DohResolver/);
  assert.match(dnsRs, /dns_over_https/);
  assert.match(dnsRs, /validate_https_public_url/);

  for (const cmd of ['get_dns_providers', 'get_dns_config', 'set_dns_config', 'test_dns_config', 'doh_fetch']) {
    assert.match(libRs, new RegExp(`dns::${cmd}`), `Missing Tauri handler dns::${cmd}`);
  }
  assert.match(libRs, /dns::apply_webview2_doh_startup\(\)/);
  assert.match(libRs, /app\.manage\(dns::DnsState::new\(\)\)/);
  assert.match(dlRs, /dns_resolver\(dns_state\.resolver\(\)\)/);
});

test('Phase 2 DoH: Frontend dnsService, smartFetch, API callers, and Settings UI are wired', () => {
  const dnsTs = read('src/services/dns.ts');
  const httpTs = read('src/services/http.ts');
  const tmdbTs = read('src/services/tmdb.ts');
  const animeTs = read('src/services/anime/AnimeRepository.ts');
  const updaterTs = read('src/services/updater.ts');
  const settingsTsx = read('src/pages/Settings.tsx');
  const dnsUiTsx = read('src/components/settings/DnsSettingsSection.tsx');
  const riveTs = read('src/services/streaming/providers/RiveStreamProvider.ts');

  assert.match(dnsTs, /isTauriRuntime/);
  assert.match(dnsTs, /isDohActive/);
  assert.match(httpTs, /invoke<DohFetchResponse>\('doh_fetch'/);
  assert.match(tmdbTs, /smartFetch/);
  assert.match(animeTs, /smartFetch/);
  assert.match(updaterTs, /smartFetch/);
  assert.match(settingsTsx, /<DnsSettingsSection\s*\/>/);
  assert.match(settingsTsx, /vidsrc\.to/, 'Settings should list vidsrc.to instead of dead vidsrc2.to');
  assert.doesNotMatch(settingsTsx, /vidsrc2\.to/);
  assert.match(dnsUiTsx, /aria-label="DNS Provider"/);
  assert.match(dnsUiTsx, /Test DNS & TMDB/);
  assert.match(dnsUiTsx, /Save DNS Settings/);
  assert.match(dnsUiTsx, /System DNS \(DoH Off\)|reset/i);
  assert.match(riveTs, /catch\s*\{[\s\S]*?return\s+false;/, 'RiveStreamProvider.testConnection must return false on error');
});
