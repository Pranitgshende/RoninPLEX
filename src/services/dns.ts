import { invoke } from '@tauri-apps/api/core';

export interface DnsProviderInfo {
  id: string;
  name: string;
  description: string;
  endpoint: string;
  bootstrap_ips: string[];
  tags: string[];
}

export interface DnsConfig {
  provider_id: string;
  custom_url: string;
  fallback_to_system: boolean;
  apply_to_webview: boolean;
}

export interface SetDnsConfigResponse {
  config: DnsConfig;
  restart_required: boolean;
  webview_synced: boolean;
}

export interface DnsTestResult {
  ok: boolean;
  provider_id: string;
  endpoint: string;
  latency_ms: number;
  resolved_ips: string[];
  vidsrc_ips: string[];
  tmdb_reachable: boolean;
  error: string | null;
}

export const DEFAULT_DNS_CONFIG: DnsConfig = {
  provider_id: 'system',
  custom_url: '',
  fallback_to_system: true,
  apply_to_webview: true,
};

export const FALLBACK_DNS_PROVIDERS: DnsProviderInfo[] = [
  {
    id: 'system',
    name: 'System DNS (DoH Off)',
    description: 'Use your operating system / ISP default DNS resolver without DoH.',
    endpoint: '',
    bootstrap_ips: [],
    tags: ['Default', 'Off'],
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare (1.1.1.1)',
    description: 'Fast, privacy-focused unfiltered DNS over HTTPS.',
    endpoint: 'https://cloudflare-dns.com/dns-query',
    bootstrap_ips: ['1.1.1.1', '1.0.0.1'],
    tags: ['Fast', 'No-Log'],
  },
  {
    id: 'cloudflare-security',
    name: 'Cloudflare Security (1.1.1.2)',
    description: 'Cloudflare DoH with malware and phishing domain blocking.',
    endpoint: 'https://security.cloudflare-dns.com/dns-query',
    bootstrap_ips: ['1.1.1.2', '1.0.0.2'],
    tags: ['Fast', 'Malware Block'],
  },
  {
    id: 'google',
    name: 'Google Public DNS (8.8.8.8)',
    description: 'Widely available global unfiltered DoH resolver.',
    endpoint: 'https://dns.google/dns-query',
    bootstrap_ips: ['8.8.8.8', '8.8.4.4'],
    tags: ['Reliable', 'Global'],
  },
  {
    id: 'quad9',
    name: 'Quad9 (9.9.9.9)',
    description: 'Non-profit Swiss privacy DNS with threat intelligence blocking.',
    endpoint: 'https://dns.quad9.net/dns-query',
    bootstrap_ips: ['9.9.9.9', '149.112.112.112'],
    tags: ['Privacy', 'Malware Block'],
  },
  {
    id: 'adguard',
    name: 'AdGuard DNS',
    description: 'Blocks ads, trackers, and malicious domains at the DNS level.',
    endpoint: 'https://dns.adguard-dns.com/dns-query',
    bootstrap_ips: ['94.140.14.14', '94.140.15.15'],
    tags: ['Ad Block', 'Privacy'],
  },
  {
    id: 'controld',
    name: 'Control D (Unfiltered)',
    description: 'Free unfiltered anycast DoH resolver with modern TLS.',
    endpoint: 'https://freedns.controld.com/p0',
    bootstrap_ips: ['76.76.2.0', '76.76.10.0'],
    tags: ['Unfiltered', 'Fast'],
  },
  {
    id: 'opendns',
    name: 'OpenDNS (Cisco)',
    description: 'Established enterprise-grade DoH resolver by Cisco.',
    endpoint: 'https://doh.opendns.com/dns-query',
    bootstrap_ips: ['208.67.222.222', '208.67.220.220'],
    tags: ['Reliable'],
  },
  {
    id: 'mullvad',
    name: 'Mullvad DNS (Unfiltered)',
    description: 'Strict zero-logging privacy DoH operated by Mullvad VPN.',
    endpoint: 'https://dns.mullvad.net/dns-query',
    bootstrap_ips: ['194.242.2.2'],
    tags: ['Privacy', 'No-Log'],
  },
  {
    id: 'cleanbrowsing',
    name: 'CleanBrowsing (Security)',
    description: 'Security-filtered DoH blocking phishing, spam, and malware.',
    endpoint: 'https://doh.cleanbrowsing.org/doh/security-filter/',
    bootstrap_ips: ['185.228.168.9', '185.228.169.9'],
    tags: ['Malware Block'],
  },
  {
    id: 'custom',
    name: 'Custom DoH Provider',
    description: 'Supply any RFC 8484 HTTPS DNS-over-HTTPS endpoint (e.g. NextDNS).',
    endpoint: '',
    bootstrap_ips: [],
    tags: ['Custom'],
  },
];

const DNS_STORAGE_KEY = 'roninplex_dns_config';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

class DnsService {
  private cachedConfig: DnsConfig = { ...DEFAULT_DNS_CONFIG };
  private initialized = false;

  constructor() {
    this.loadCachedConfig();
    if (isTauriRuntime()) {
      void this.getConfig();
    }
  }

  private loadCachedConfig(): void {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(DNS_STORAGE_KEY);
        if (raw) {
          this.cachedConfig = { ...DEFAULT_DNS_CONFIG, ...JSON.parse(raw) };
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }

  private saveCachedConfig(cfg: DnsConfig): void {
    this.cachedConfig = { ...cfg };
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(DNS_STORAGE_KEY, JSON.stringify(cfg));
      }
    } catch {
      // Ignore storage access errors
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('roninplex_dns_change', { detail: cfg }));
    }
  }

  public getCachedConfig(): DnsConfig {
    return this.cachedConfig;
  }

  public isDohActive(): boolean {
    return isTauriRuntime() && this.cachedConfig.provider_id !== 'system';
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  public async getProviders(): Promise<DnsProviderInfo[]> {
    if (!isTauriRuntime()) {
      return FALLBACK_DNS_PROVIDERS;
    }
    try {
      return await invoke<DnsProviderInfo[]>('get_dns_providers');
    } catch {
      return FALLBACK_DNS_PROVIDERS;
    }
  }

  public async getConfig(): Promise<DnsConfig> {
    if (!isTauriRuntime()) {
      this.initialized = true;
      return this.cachedConfig;
    }
    try {
      const cfg = await invoke<DnsConfig>('get_dns_config');
      this.initialized = true;
      this.saveCachedConfig(cfg);
      return cfg;
    } catch {
      this.initialized = true;
      return this.cachedConfig;
    }
  }

  public async setConfig(config: DnsConfig): Promise<SetDnsConfigResponse> {
    if (!isTauriRuntime()) {
      this.saveCachedConfig(config);
      return {
        config,
        restart_required: false,
        webview_synced: false,
      };
    }
    const res = await invoke<SetDnsConfigResponse>('set_dns_config', { config });
    this.saveCachedConfig(res.config);
    return res;
  }

  public async testConfig(config?: DnsConfig): Promise<DnsTestResult> {
    if (!isTauriRuntime()) {
      return {
        ok: false,
        provider_id: config?.provider_id ?? this.cachedConfig.provider_id,
        endpoint: config?.custom_url ?? this.cachedConfig.custom_url,
        latency_ms: 0,
        resolved_ips: [],
        vidsrc_ips: [],
        tmdb_reachable: false,
        error: 'DoH diagnostics require the RoninPLEX desktop app (Tauri runtime).',
      };
    }
    return await invoke<DnsTestResult>('test_dns_config', {
      config: config ?? null,
    });
  }
}

export const dnsService = new DnsService();
