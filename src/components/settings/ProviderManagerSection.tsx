import React, { useState, useMemo } from 'react';
import {
  ChevronUp,
  ChevronDown,
  Trash2,
  Pencil,
  Check,
  X,
  Plus,
  RefreshCw,
  RotateCcw,
  Globe,
  ShieldCheck,
  AlertTriangle,
  Wifi,
  WifiOff,
  Server,
} from 'lucide-react';
import { useUser } from '../../context/UserContext';
import { DeclarativeCustomProvider } from '../../types/user';
import { streamingManager } from '../../services/streaming/StreamingManager';
import { validateCustomProviderUrl } from '../../services/streaming/providers/CustomConfigProvider';
import {
  probeProviderUrl,
  ProviderProbeResult,
  validateProviderBaseUrl,
  normalizeBaseUrl,
} from '../../services/streaming/providerProbe';

const DEFAULT_MANAGED_IDS = ['vidsrc-me', 'rive', 'vidlink', 'vidsrc-to', '2embed'];

interface ManagedEntry {
  id: string;
  name: string;
  isCustom: boolean;
  enabled: boolean;
  baseUrl: string;
  defaultBaseUrl: string;
  customProvider?: DeclarativeCustomProvider;
}

export const ProviderManagerSection: React.FC = () => {
  const { preferences, updatePreferences } = useUser();

  const [probeResults, setProbeResults] = useState<Record<string, ProviderProbeResult>>({});
  const [testingIds, setTestingIds] = useState<Record<string, boolean>>({});
  const [isTestingAll, setIsTestingAll] = useState(false);

  // Domain override editor (built-in providers)
  const [editingDomainId, setEditingDomainId] = useState<string | null>(null);
  const [domainInput, setDomainInput] = useState('');
  const [domainError, setDomainError] = useState<string | null>(null);

  // Custom provider add / edit form
  const [isAddingCustom, setIsAddingCustom] = useState(false);
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [customName, setCustomName] = useState('');
  const [customMovieUrl, setCustomMovieUrl] = useState('');
  const [customTvUrl, setCustomTvUrl] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);

  const entries = useMemo<ManagedEntry[]>(() => {
    const disabledSet = new Set(preferences.disabledProviderIds || []);
    const customList = preferences.customProviders || [];
    const overrides = preferences.providerDomainOverrides || {};

    const byId = new Map<string, ManagedEntry>();

    for (const id of DEFAULT_MANAGED_IDS) {
      const registered = streamingManager.getRegisteredProviders().find((p) => p.getId() === id);
      if (!registered) continue;
      const defaultBaseUrl = streamingManager.getProviderDefaultBaseUrl(id);
      const baseUrl = overrides[id] || streamingManager.getProviderBaseUrl(id) || defaultBaseUrl;
      byId.set(id, {
        id,
        name: registered.getName(),
        isCustom: false,
        enabled: !disabledSet.has(id),
        baseUrl,
        defaultBaseUrl,
      });
    }

    for (const cp of customList) {
      let origin = '';
      try {
        origin = new URL(cp.movieUrlTemplate.replace(/\{[^}]+\}/g, '1')).origin;
      } catch {
        origin = cp.movieUrlTemplate;
      }
      byId.set(cp.id, {
        id: cp.id,
        name: cp.name,
        isCustom: true,
        enabled: cp.enabled !== false && !disabledSet.has(cp.id),
        baseUrl: origin,
        defaultBaseUrl: origin,
        customProvider: cp,
      });
    }

    const order =
      Array.isArray(preferences.providerOrder) && preferences.providerOrder.length > 0
        ? preferences.providerOrder
        : [];
    const sorted: ManagedEntry[] = [];
    for (const id of order) {
      const entry = byId.get(id);
      if (entry) {
        sorted.push(entry);
        byId.delete(id);
      }
    }
    for (const id of DEFAULT_MANAGED_IDS) {
      const entry = byId.get(id);
      if (entry) {
        sorted.push(entry);
        byId.delete(id);
      }
    }
    for (const entry of byId.values()) {
      sorted.push(entry);
    }
    return sorted;
  }, [preferences.providerOrder, preferences.disabledProviderIds, preferences.providerDomainOverrides, preferences.customProviders]);

  const persistOrder = (nextIds: string[]) => {
    updatePreferences({ providerOrder: nextIds });
    const firstEnabled = nextIds.find((id) => {
      const entry = entries.find((e) => e.id === id);
      return entry?.enabled;
    });
    if (firstEnabled && !preferences.customProviders?.some((cp) => cp.id === firstEnabled)) {
      streamingManager.setActiveProviderId(firstEnabled);
      updatePreferences({ providerOrder: nextIds, defaultProvider: firstEnabled });
    }
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= entries.length) return;
    const ids = entries.map((e) => e.id);
    const tmp = ids[index];
    ids[index] = ids[target];
    ids[target] = tmp;
    persistOrder(ids);
  };

  const handleToggleEnabled = (entry: ManagedEntry) => {
    if (entry.isCustom && entry.customProvider) {
      const updated = (preferences.customProviders || []).map((cp) =>
        cp.id === entry.id ? { ...cp, enabled: !entry.enabled } : cp
      );
      updatePreferences({ customProviders: updated });
      return;
    }
    const disabledSet = new Set(preferences.disabledProviderIds || []);
    if (entry.enabled) {
      disabledSet.add(entry.id);
    } else {
      disabledSet.delete(entry.id);
    }
    updatePreferences({ disabledProviderIds: Array.from(disabledSet) });
  };

  const handleStartEditDomain = (entry: ManagedEntry) => {
    setEditingDomainId(entry.id);
    setDomainInput(entry.baseUrl);
    setDomainError(null);
  };

  const handleSaveDomain = (id: string) => {
    const validation = validateProviderBaseUrl(domainInput);
    if (!validation.valid) {
      setDomainError(validation.error || 'Invalid URL.');
      return;
    }
    const normalized = normalizeBaseUrl(domainInput);
    const overrides = { ...(preferences.providerDomainOverrides || {}) };
    const defaultUrl = streamingManager.getProviderDefaultBaseUrl(id);
    if (normalized === defaultUrl) {
      delete overrides[id];
    } else {
      overrides[id] = normalized;
    }
    updatePreferences({ providerDomainOverrides: overrides });
    setEditingDomainId(null);
    setDomainError(null);
    setProbeResults((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleResetDomain = (id: string) => {
    const overrides = { ...(preferences.providerDomainOverrides || {}) };
    delete overrides[id];
    updatePreferences({ providerDomainOverrides: overrides });
    setEditingDomainId(null);
    setDomainError(null);
    setProbeResults((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleTestOne = async (entry: ManagedEntry) => {
    setTestingIds((prev) => ({ ...prev, [entry.id]: true }));
    try {
      const res = await probeProviderUrl(entry.baseUrl, 4500, true);
      setProbeResults((prev) => ({ ...prev, [entry.id]: res }));
    } finally {
      setTestingIds((prev) => ({ ...prev, [entry.id]: false }));
    }
  };

  const handleTestAll = async () => {
    setIsTestingAll(true);
    try {
      await Promise.all(entries.map((entry) => handleTestOne(entry)));
    } finally {
      setIsTestingAll(false);
    }
  };

  const openAddCustom = () => {
    setEditingCustomId(null);
    setCustomName('');
    setCustomMovieUrl('');
    setCustomTvUrl('');
    setCustomError(null);
    setIsAddingCustom(true);
  };

  const openEditCustom = (cp: DeclarativeCustomProvider) => {
    setEditingCustomId(cp.id);
    setCustomName(cp.name);
    setCustomMovieUrl(cp.movieUrlTemplate);
    setCustomTvUrl(cp.tvUrlTemplate);
    setCustomError(null);
    setIsAddingCustom(true);
  };

  const handleSaveCustom = () => {
    setCustomError(null);
    if (!customName.trim()) {
      setCustomError('Provider name is required.');
      return;
    }
    const movieValidation = validateCustomProviderUrl(customMovieUrl);
    if (!movieValidation.valid) {
      setCustomError(`Movie URL error: ${movieValidation.error}`);
      return;
    }
    const tvValidation = validateCustomProviderUrl(customTvUrl);
    if (!tvValidation.valid) {
      setCustomError(`TV URL error: ${tvValidation.error}`);
      return;
    }

    const current = preferences.customProviders || [];
    if (editingCustomId) {
      const updated = current.map((cp) =>
        cp.id === editingCustomId
          ? {
              ...cp,
              name: customName.trim(),
              movieUrlTemplate: customMovieUrl.trim(),
              tvUrlTemplate: customTvUrl.trim(),
            }
          : cp
      );
      updatePreferences({ customProviders: updated });
    } else {
      const newProvider: DeclarativeCustomProvider = {
        id: `custom-${Date.now()}`,
        name: customName.trim(),
        enabled: true,
        priority: entries.length + 1,
        movieUrlTemplate: customMovieUrl.trim(),
        tvUrlTemplate: customTvUrl.trim(),
        supportedTypes: ['movie', 'tv'],
        mode: 'embed',
      };
      updatePreferences({
        customProviders: [...current, newProvider],
        providerOrder: [...entries.map((e) => e.id), newProvider.id],
      });
    }

    setIsAddingCustom(false);
    setEditingCustomId(null);
    setCustomName('');
    setCustomMovieUrl('');
    setCustomTvUrl('');
  };

  const handleDeleteCustom = (id: string) => {
    const updatedCustom = (preferences.customProviders || []).filter((p) => p.id !== id);
    const updatedOrder = (preferences.providerOrder || []).filter((pid) => pid !== id);
    const updatedDisabled = (preferences.disabledProviderIds || []).filter((pid) => pid !== id);
    updatePreferences({
      customProviders: updatedCustom,
      providerOrder: updatedOrder,
      disabledProviderIds: updatedDisabled,
    });
  };

  const handleResetAllProviders = () => {
    updatePreferences({
      providerOrder: [],
      disabledProviderIds: [],
      providerDomainOverrides: {},
      defaultProvider: 'vidsrc-me',
    });
    streamingManager.setActiveProviderId('vidsrc-me');
    setProbeResults({});
  };

  return (
    <div className="pt-3 space-y-4 border-t border-white/5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Server className="w-4 h-4 text-brand-400" />
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">Manage Providers & Priority</h3>
            <p className="text-xs text-slate-400">
              Reorder fallback priority, disable broken providers, override mirrors, or add/edit custom providers.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTestAll}
            disabled={isTestingAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 disabled:opacity-50 text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isTestingAll ? 'animate-spin' : ''}`} />
            <span>{isTestingAll ? 'Testing...' : 'Test All'}</span>
          </button>
          <button
            type="button"
            onClick={handleResetAllProviders}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
            title="Restore default provider order, domains, and enable all built-in providers"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
          {!isAddingCustom && (
            <button
              type="button"
              onClick={openAddCustom}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Custom</span>
            </button>
          )}
        </div>
      </div>

      {/* Add / Edit Custom Provider Form */}
      {isAddingCustom && (
        <div className="p-4 rounded-xl bg-surface-100/60 border border-brand-500/30 space-y-3 animate-fade-in">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-brand-400" />
            <h4 className="text-xs font-bold text-white uppercase tracking-wider">
              {editingCustomId ? 'Edit Custom Provider' : 'New Custom Provider'}
            </h4>
          </div>
          {customError && (
            <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{customError}</span>
            </div>
          )}
          <div className="space-y-2">
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Provider Name (e.g. My Custom Stream)"
              className="w-full px-3 py-2 rounded-lg bg-surface-200 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
            />
            <input
              type="text"
              value={customMovieUrl}
              onChange={(e) => setCustomMovieUrl(e.target.value)}
              placeholder="Movie URL Template (e.g. https://provider.app/embed/movie/{tmdbId})"
              className="w-full px-3 py-2 rounded-lg bg-surface-200 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-brand-500 font-mono"
            />
            <input
              type="text"
              value={customTvUrl}
              onChange={(e) => setCustomTvUrl(e.target.value)}
              placeholder="TV URL Template (e.g. https://provider.app/embed/tv/{tmdbId}/{season}/{episode})"
              className="w-full px-3 py-2 rounded-lg bg-surface-200 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-brand-500 font-mono"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setIsAddingCustom(false);
                setEditingCustomId(null);
                setCustomError(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-surface-200 hover:bg-surface-300 text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveCustom}
              className="px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              {editingCustomId ? 'Update Provider' : 'Save Provider'}
            </button>
          </div>
        </div>
      )}

      {/* Priority List */}
      <div className="space-y-2">
        {entries.map((entry, idx) => {
          const probe = probeResults[entry.id];
          const isTesting = Boolean(testingIds[entry.id]);
          const isOverridden = !entry.isCustom && entry.baseUrl !== entry.defaultBaseUrl;

          return (
            <div
              key={entry.id}
              className={`rounded-xl border p-3 transition-colors space-y-2 ${
                entry.enabled
                  ? 'bg-surface-100/50 border-white/5'
                  : 'bg-surface-100/20 border-white/[0.04] opacity-70'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="w-6 h-6 rounded-lg bg-white/[0.05] text-slate-300 text-[11px] font-bold font-mono flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>

                  <label className="relative inline-flex items-center cursor-pointer flex-shrink-0" title={entry.enabled ? 'Disable provider' : 'Enable provider'}>
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={entry.enabled}
                      onChange={() => handleToggleEnabled(entry)}
                      aria-label={`Enable ${entry.name}`}
                    />
                    <div className="w-9 h-5 bg-surface-200 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-slate-400 peer-checked:after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand-500"></div>
                  </label>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`text-xs font-bold truncate ${entry.enabled ? 'text-white' : 'text-slate-400 line-through'}`}>
                        {entry.name}
                      </span>
                      {entry.isCustom && (
                        <span className="px-1.5 py-0.5 rounded bg-brand-500/20 text-brand-300 text-[10px] font-semibold">Custom</span>
                      )}
                      {isOverridden && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-semibold">Mirror</span>
                      )}
                      {!entry.enabled && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-500/20 text-slate-300 text-[10px] font-semibold">Disabled</span>
                      )}
                      {probe && (
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            probe.reachable
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {probe.reachable ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                          {probe.reachable
                            ? `OK (${probe.latencyMs}ms)`
                            : `${probe.reason || 'Unreachable'}`}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 font-mono truncate">{entry.baseUrl}</p>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleTestOne(entry)}
                    disabled={isTesting}
                    className="px-2 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] text-slate-300 hover:text-white text-[10px] font-semibold transition-colors disabled:opacity-40 cursor-pointer"
                    title="Test reachability"
                    aria-label={`Test ${entry.name}`}
                  >
                    {isTesting ? '...' : 'Test'}
                  </button>

                  {!entry.isCustom ? (
                    <button
                      type="button"
                      onClick={() => handleStartEditDomain(entry)}
                      className="p-1.5 rounded-lg bg-surface-200 text-slate-400 hover:text-white transition-colors cursor-pointer"
                      title="Change mirror domain URL"
                      aria-label={`Change domain for ${entry.name}`}
                    >
                      <Globe className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => entry.customProvider && openEditCustom(entry.customProvider)}
                        className="p-1.5 rounded-lg bg-surface-200 text-slate-400 hover:text-white transition-colors cursor-pointer"
                        title="Edit custom provider"
                        aria-label={`Edit ${entry.name}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCustom(entry.id)}
                        className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition-colors cursor-pointer"
                        title="Delete custom provider"
                        aria-label={`Delete ${entry.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => handleMove(idx, -1)}
                    disabled={idx === 0}
                    className="p-1.5 rounded-lg bg-surface-200 text-slate-400 hover:text-white disabled:opacity-30 transition-colors cursor-pointer"
                    aria-label={`Move ${entry.name} up`}
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(idx, 1)}
                    disabled={idx === entries.length - 1}
                    className="p-1.5 rounded-lg bg-surface-200 text-slate-400 hover:text-white disabled:opacity-30 transition-colors cursor-pointer"
                    aria-label={`Move ${entry.name} down`}
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Inline Domain Override Editor */}
              {editingDomainId === entry.id && (
                <div className="pt-2 border-t border-white/5 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                  <input
                    type="url"
                    value={domainInput}
                    onChange={(e) => {
                      setDomainInput(e.target.value);
                      setDomainError(null);
                    }}
                    placeholder={entry.defaultBaseUrl}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-surface-200 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-brand-500"
                  />
                  <div className="flex items-center gap-1.5">
                    {isOverridden && (
                      <button
                        type="button"
                        onClick={() => handleResetDomain(entry.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-surface-200 hover:bg-surface-300 text-slate-300 text-xs font-semibold cursor-pointer"
                      >
                        Reset Default
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleSaveDomain(entry.id)}
                      className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                      aria-label="Save domain override"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingDomainId(null);
                        setDomainError(null);
                      }}
                      className="p-1.5 rounded-lg bg-surface-200 hover:bg-surface-300 text-slate-300 cursor-pointer"
                      aria-label="Cancel domain override"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
              {editingDomainId === entry.id && domainError && (
                <p className="text-[11px] text-rose-400">{domainError}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
