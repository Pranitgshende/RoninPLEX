import React, { useState, useEffect, useMemo } from 'react';
import { Globe, ShieldCheck, RefreshCw, Check, AlertTriangle, Info } from 'lucide-react';
import {
  dnsService,
  DnsConfig,
  DnsProviderInfo,
  DnsTestResult,
  DEFAULT_DNS_CONFIG,
  FALLBACK_DNS_PROVIDERS,
} from '../../services/dns';
import { useRefresh } from '../../context/RefreshContext';

export const DnsSettingsSection: React.FC = () => {
  const { triggerRefresh } = useRefresh();
  const [providers, setProviders] = useState<DnsProviderInfo[]>(FALLBACK_DNS_PROVIDERS);
  const [draft, setDraft] = useState<DnsConfig>(() => dnsService.getCachedConfig());
  const [savedConfig, setSavedConfig] = useState<DnsConfig>(() => dnsService.getCachedConfig());
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [restartNeeded, setRestartNeeded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<DnsTestResult | null>(null);

  useEffect(() => {
    let mounted = true;
    Promise.all([dnsService.getProviders(), dnsService.getConfig()]).then(([list, cfg]) => {
      if (!mounted) return;
      if (list.length > 0) setProviders(list);
      setDraft(cfg);
      setSavedConfig(cfg);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const selectedProvider = useMemo(
    () => providers.find((p) => p.id === draft.provider_id) ?? providers[0] ?? FALLBACK_DNS_PROVIDERS[0],
    [providers, draft.provider_id]
  );

  const isDirty =
    draft.provider_id !== savedConfig.provider_id ||
    draft.custom_url.trim() !== savedConfig.custom_url.trim() ||
    draft.fallback_to_system !== savedConfig.fallback_to_system ||
    draft.apply_to_webview !== savedConfig.apply_to_webview;

  const isDohEnabled = draft.provider_id !== 'system';

  const handleSave = async () => {
    setErrorMsg(null);
    setSaveMessage(null);

    if (draft.provider_id === 'custom' && !draft.custom_url.trim().startsWith('https://')) {
      setErrorMsg('Custom DoH endpoint must start with https://');
      return;
    }

    setIsSaving(true);
    try {
      const normalized: DnsConfig = {
        ...draft,
        custom_url: draft.custom_url.trim(),
      };
      const res = await dnsService.setConfig(normalized);
      setSavedConfig(res.config);
      setDraft(res.config);
      setRestartNeeded(res.restart_required && res.config.apply_to_webview);
      setSaveMessage(
        res.config.provider_id === 'system'
          ? 'Switched back to System DNS (DoH disabled).'
          : `Saved ${selectedProvider.name}. API requests now use this resolver.`
      );
      triggerRefresh({ silent: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    setErrorMsg(null);
    setTestResult(null);
    setIsTesting(true);
    try {
      const res = await dnsService.testConfig({
        ...draft,
        custom_url: draft.custom_url.trim(),
      });
      setTestResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsTesting(false);
    }
  };

  const handleReset = () => {
    setDraft({ ...DEFAULT_DNS_CONFIG });
    setErrorMsg(null);
    setSaveMessage(null);
    setTestResult(null);
  };

  return (
    <section className="bg-surface-200/40 border border-white/5 rounded-2xl p-5 sm:p-6 space-y-5 glass-subtle">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Globe className="w-5 h-5 text-brand-400" />
          <div>
            <h2 className="text-lg font-bold text-white">DNS over HTTPS (DoH)</h2>
            <p className="text-xs text-slate-400">
              Bypass ISP DNS blocks for TMDB, AniList, downloads, and streaming embeds.
            </p>
          </div>
        </div>
        <span
          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
            savedConfig.provider_id === 'system'
              ? 'bg-slate-500/15 text-slate-300 border-slate-500/30'
              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
          }`}
        >
          {savedConfig.provider_id === 'system'
            ? 'DoH Off (System DNS)'
            : `Active: ${providers.find((p) => p.id === savedConfig.provider_id)?.name ?? savedConfig.provider_id}`}
        </span>
      </div>

      {/* Provider Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-3 border-b border-white/5">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-white">DNS Provider</h3>
          <p className="text-xs text-slate-400">{selectedProvider.description}</p>
          {selectedProvider.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {selectedProvider.tags.map((tag) => (
                <span
                  key={tag}
                  className="px-2 py-0.5 rounded-md bg-brand-500/10 text-brand-300 border border-brand-500/20 text-[10px] font-semibold"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
        <select
          value={draft.provider_id}
          onChange={(e) => {
            setDraft((prev) => ({ ...prev, provider_id: e.target.value }));
            setTestResult(null);
            setSaveMessage(null);
            setErrorMsg(null);
          }}
          className="bg-surface-100 border border-white/10 rounded-xl px-4 py-2 text-sm font-semibold text-white outline-none focus:border-brand-500 min-w-[240px]"
          aria-label="DNS Provider"
        >
          {providers.map((provider) => (
            <option key={provider.id} value={provider.id}>
              {provider.name}
            </option>
          ))}
        </select>
      </div>

      {/* Custom DoH URL */}
      {draft.provider_id === 'custom' && (
        <div className="space-y-2 py-2 border-b border-white/5">
          <label htmlFor="custom-doh-url" className="block text-xs font-semibold text-slate-300">
            Custom DoH Endpoint URL (RFC 8484 HTTPS)
          </label>
          <input
            id="custom-doh-url"
            type="url"
            value={draft.custom_url}
            onChange={(e) => {
              setDraft((prev) => ({ ...prev, custom_url: e.target.value }));
              setErrorMsg(null);
            }}
            placeholder="https://dns.nextdns.io/your-id"
            className="w-full px-3.5 py-2 rounded-xl bg-surface-100 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-brand-500 font-mono"
          />
        </div>
      )}

      {/* Toggles when DoH is enabled */}
      {isDohEnabled && (
        <div className="space-y-1">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-3 border-b border-white/5">
            <div>
              <h3 className="text-sm font-semibold text-white">Fallback to System DNS</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Automatically fall back to OS DNS if the selected DoH server is unreachable.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
              <input
                type="checkbox"
                className="sr-only peer"
                checked={draft.fallback_to_system}
                onChange={(e) => setDraft((prev) => ({ ...prev, fallback_to_system: e.target.checked }))}
                aria-label="Fallback to System DNS"
              />
              <div className="w-11 h-6 bg-surface-100 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-slate-300 peer-checked:after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-500 shadow-inner"></div>
            </label>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-3 border-b border-white/5">
            <div>
              <h3 className="text-sm font-semibold text-white">Apply to Embedded Players & Posters</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Syncs WebView2 Secure DNS prefs so embedded streams and artwork also use DoH (takes effect after restart).
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
              <input
                type="checkbox"
                className="sr-only peer"
                checked={draft.apply_to_webview}
                onChange={(e) => setDraft((prev) => ({ ...prev, apply_to_webview: e.target.checked }))}
                aria-label="Apply to Embedded Players and Posters"
              />
              <div className="w-11 h-6 bg-surface-100 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-slate-300 peer-checked:after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-500 shadow-inner"></div>
            </label>
          </div>
        </div>
      )}

      {/* Alerts & Test Diagnostics */}
      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {saveMessage && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs space-y-1">
          <div className="flex items-center gap-2 font-semibold">
            <Check className="w-4 h-4 shrink-0" />
            <span>{saveMessage}</span>
          </div>
          {restartNeeded && (
            <p className="text-[11px] text-amber-300 pl-6">
              Restart RoninPLEX for embedded video iframes and poster images to switch to the new WebView2 DNS setting.
            </p>
          )}
        </div>
      )}

      {testResult && (
        <div
          className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
            testResult.ok
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2 font-semibold">
            <span className="flex items-center gap-1.5">
              {testResult.ok ? <ShieldCheck className="w-4 h-4 text-emerald-400" /> : <AlertTriangle className="w-4 h-4 text-rose-400" />}
              {testResult.ok ? 'DNS & TMDB Reachable' : 'DNS Test Failed'}
            </span>
            <span className="font-mono text-[11px] opacity-85">{testResult.latency_ms} ms</span>
          </div>
          {testResult.resolved_ips.length > 0 && (
            <p className="font-mono text-[11px] opacity-90">
              api.themoviedb.org → {testResult.resolved_ips.slice(0, 3).join(', ')}
            </p>
          )}
          {testResult.vidsrc_ips.length > 0 && (
            <p className="font-mono text-[11px] opacity-90">
              vidsrc.to → {testResult.vidsrc_ips.slice(0, 3).join(', ')}
            </p>
          )}
          {testResult.error && <p className="text-[11px] text-rose-300">{testResult.error}</p>}
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <button
          type="button"
          onClick={handleReset}
          className="text-xs font-semibold text-slate-400 hover:text-white transition-colors cursor-pointer"
        >
          Reset to System DNS
        </button>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleTest}
            disabled={isTesting}
            className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 disabled:opacity-50 text-slate-100 text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
            <span>{isTesting ? 'Testing...' : 'Test DNS & TMDB'}</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || !isDirty}
            className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 disabled:opacity-50 text-white text-xs font-bold shadow-lg shadow-brand-600/20 transition-colors cursor-pointer"
          >
            {isSaving ? 'Saving...' : 'Save DNS Settings'}
          </button>
        </div>
      </div>

      {/* Honest technical note */}
      <div className="p-3 rounded-xl bg-surface-100/40 border border-white/5 flex items-start gap-2.5 text-[11px] text-slate-400 leading-relaxed">
        <Info className="w-4 h-4 text-brand-400 shrink-0 mt-0.5" />
        <p>
          TMDB, AniList, update checks, and downloads use your selected DoH provider immediately (with hardcoded bootstrap IPs so ISP DNS cannot block the DoH server). DoH bypasses DNS blocks like <code className="text-slate-300">vidsrc.to</code>, but cannot bypass ISP SNI/DPI connection resets (e.g. <code className="text-slate-300">www.rivestream.app</code> on some networks).
        </p>
      </div>
    </section>
  );
};
