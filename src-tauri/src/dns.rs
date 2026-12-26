use std::collections::HashMap;
use std::error::Error;
use std::fs;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use reqwest::header::{ACCEPT, CONTENT_TYPE};
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DnsProviderInfo {
    pub id: String,
    pub name: String,
    pub description: String,
    pub endpoint: String,
    pub bootstrap_ips: Vec<String>,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DnsConfig {
    pub provider_id: String,
    pub custom_url: String,
    pub fallback_to_system: bool,
    pub apply_to_webview: bool,
}

impl Default for DnsConfig {
    fn default() -> Self {
        Self {
            provider_id: "system".to_string(),
            custom_url: String::new(),
            fallback_to_system: true,
            apply_to_webview: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SetDnsConfigResponse {
    pub config: DnsConfig,
    pub restart_required: bool,
    pub webview_synced: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DnsTestResult {
    pub ok: bool,
    pub provider_id: String,
    pub endpoint: String,
    pub latency_ms: u64,
    pub resolved_ips: Vec<String>,
    pub vidsrc_ips: Vec<String>,
    pub tmdb_reachable: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct DohFetchRequest {
    pub url: String,
    pub method: Option<String>,
    pub headers: Option<HashMap<String, String>>,
    pub body: Option<String>,
    pub timeout_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct DohFetchResponse {
    pub ok: bool,
    pub status: u16,
    pub status_text: String,
    pub body: String,
    pub content_type: String,
}

#[derive(Clone)]
struct DnsCacheEntry {
    ips: Vec<IpAddr>,
    expires_at: Instant,
}

struct DnsInner {
    config: DnsConfig,
    cache: HashMap<String, DnsCacheEntry>,
    bootstrap_clients: HashMap<String, reqwest::Client>,
}

#[derive(Clone)]
pub struct DohResolver {
    inner: Arc<Mutex<DnsInner>>,
}

pub struct DnsState {
    resolver: Arc<DohResolver>,
}

impl DnsState {
    pub fn new() -> Self {
        let config = load_dns_config();
        let inner = Arc::new(Mutex::new(DnsInner {
            config,
            cache: HashMap::new(),
            bootstrap_clients: HashMap::new(),
        }));
        Self {
            resolver: Arc::new(DohResolver { inner }),
        }
    }

    pub fn resolver(&self) -> Arc<DohResolver> {
        self.resolver.clone()
    }

    pub fn get_config(&self) -> DnsConfig {
        self.resolver
            .inner
            .lock()
            .map(|guard| guard.config.clone())
            .unwrap_or_default()
    }

    pub fn set_config(&self, new_config: DnsConfig) -> Result<SetDnsConfigResponse, String> {
        validate_dns_config(&new_config)?;

        let old_config = self.get_config();
        persist_dns_config(&new_config)?;

        if let Ok(mut guard) = self.resolver.inner.lock() {
            guard.config = new_config.clone();
            guard.cache.clear();
            guard.bootstrap_clients.clear();
        }

        let webview_synced = sync_webview2_doh_local_state(&new_config).is_ok();
        let restart_required = old_config.provider_id != new_config.provider_id
            || old_config.custom_url != new_config.custom_url
            || old_config.apply_to_webview != new_config.apply_to_webview
            || old_config.fallback_to_system != new_config.fallback_to_system;

        Ok(SetDnsConfigResponse {
            config: new_config,
            restart_required,
            webview_synced,
        })
    }
}

pub fn builtin_providers() -> Vec<DnsProviderInfo> {
    vec![
        DnsProviderInfo {
            id: "system".into(),
            name: "System DNS (DoH Off)".into(),
            description: "Use your operating system / ISP default DNS resolver without DoH.".into(),
            endpoint: String::new(),
            bootstrap_ips: vec![],
            tags: vec!["Default".into(), "Off".into()],
        },
        DnsProviderInfo {
            id: "cloudflare".into(),
            name: "Cloudflare (1.1.1.1)".into(),
            description: "Fast, privacy-focused unfiltered DNS over HTTPS.".into(),
            endpoint: "https://cloudflare-dns.com/dns-query".into(),
            bootstrap_ips: vec!["1.1.1.1".into(), "1.0.0.1".into()],
            tags: vec!["Fast".into(), "No-Log".into()],
        },
        DnsProviderInfo {
            id: "cloudflare-security".into(),
            name: "Cloudflare Security (1.1.1.2)".into(),
            description: "Cloudflare DoH with malware and phishing domain blocking.".into(),
            endpoint: "https://security.cloudflare-dns.com/dns-query".into(),
            bootstrap_ips: vec!["1.1.1.2".into(), "1.0.0.2".into()],
            tags: vec!["Fast".into(), "Malware Block".into()],
        },
        DnsProviderInfo {
            id: "google".into(),
            name: "Google Public DNS (8.8.8.8)".into(),
            description: "Widely available global unfiltered DoH resolver.".into(),
            endpoint: "https://dns.google/dns-query".into(),
            bootstrap_ips: vec!["8.8.8.8".into(), "8.8.4.4".into()],
            tags: vec!["Reliable".into(), "Global".into()],
        },
        DnsProviderInfo {
            id: "quad9".into(),
            name: "Quad9 (9.9.9.9)".into(),
            description: "Non-profit Swiss privacy DNS with threat intelligence blocking.".into(),
            endpoint: "https://dns.quad9.net/dns-query".into(),
            bootstrap_ips: vec!["9.9.9.9".into(), "149.112.112.112".into()],
            tags: vec!["Privacy".into(), "Malware Block".into()],
        },
        DnsProviderInfo {
            id: "adguard".into(),
            name: "AdGuard DNS".into(),
            description: "Blocks ads, trackers, and malicious domains at the DNS level.".into(),
            endpoint: "https://dns.adguard-dns.com/dns-query".into(),
            bootstrap_ips: vec!["94.140.14.14".into(), "94.140.15.15".into()],
            tags: vec!["Ad Block".into(), "Privacy".into()],
        },
        DnsProviderInfo {
            id: "controld".into(),
            name: "Control D (Unfiltered)".into(),
            description: "Free unfiltered anycast DoH resolver with modern TLS.".into(),
            endpoint: "https://freedns.controld.com/p0".into(),
            bootstrap_ips: vec!["76.76.2.0".into(), "76.76.10.0".into()],
            tags: vec!["Unfiltered".into(), "Fast".into()],
        },
        DnsProviderInfo {
            id: "opendns".into(),
            name: "OpenDNS (Cisco)".into(),
            description: "Established enterprise-grade DoH resolver by Cisco.".into(),
            endpoint: "https://doh.opendns.com/dns-query".into(),
            bootstrap_ips: vec!["208.67.222.222".into(), "208.67.220.220".into()],
            tags: vec!["Reliable".into()],
        },
        DnsProviderInfo {
            id: "mullvad".into(),
            name: "Mullvad DNS (Unfiltered)".into(),
            description: "Strict zero-logging privacy DoH operated by Mullvad VPN.".into(),
            endpoint: "https://dns.mullvad.net/dns-query".into(),
            bootstrap_ips: vec!["194.242.2.2".into()],
            tags: vec!["Privacy".into(), "No-Log".into()],
        },
        DnsProviderInfo {
            id: "cleanbrowsing".into(),
            name: "CleanBrowsing (Security)".into(),
            description: "Security-filtered DoH blocking phishing, spam, and malware.".into(),
            endpoint: "https://doh.cleanbrowsing.org/doh/security-filter/".into(),
            bootstrap_ips: vec!["185.228.168.9".into(), "185.228.169.9".into()],
            tags: vec!["Malware Block".into()],
        },
        DnsProviderInfo {
            id: "custom".into(),
            name: "Custom DoH Provider".into(),
            description: "Supply any RFC 8484 HTTPS DNS-over-HTTPS endpoint (e.g. NextDNS).".into(),
            endpoint: String::new(),
            bootstrap_ips: vec![],
            tags: vec!["Custom".into()],
        },
    ]
}

fn find_provider(provider_id: &str) -> Option<DnsProviderInfo> {
    builtin_providers()
        .into_iter()
        .find(|p| p.id == provider_id)
}

fn resolve_endpoint(config: &DnsConfig) -> Result<Option<(String, Vec<IpAddr>)>, String> {
    if config.provider_id == "system" {
        return Ok(None);
    }

    if config.provider_id == "custom" {
        let trimmed = config.custom_url.trim();
        validate_https_public_url(trimmed)?;
        return Ok(Some((trimmed.to_string(), vec![])));
    }

    let provider = find_provider(&config.provider_id)
        .ok_or_else(|| format!("Unknown DNS provider '{}'", config.provider_id))?;

    if provider.endpoint.is_empty() {
        return Ok(None);
    }

    let bootstrap_ips = provider
        .bootstrap_ips
        .iter()
        .filter_map(|s| s.parse::<IpAddr>().ok())
        .collect::<Vec<_>>();

    Ok(Some((provider.endpoint, bootstrap_ips)))
}

fn is_disallowed_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            v4.is_loopback()
                || v4.is_private()
                || v4.is_link_local()
                || v4.is_unspecified()
                || v4.is_multicast()
                || v4.is_broadcast()
                || (v4.octets()[0] == 100 && (v4.octets()[1] & 0xC0) == 64)
        }
        IpAddr::V6(v6) => {
            v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || (v6.segments()[0] & 0xfe00) == 0xfc00
                || (v6.segments()[0] & 0xffc0) == 0xfe80
        }
    }
}

pub fn validate_https_public_url(url_str: &str) -> Result<reqwest::Url, String> {
    let parsed = reqwest::Url::parse(url_str.trim())
        .map_err(|_| "Invalid URL format".to_string())?;

    if parsed.scheme() != "https" {
        return Err("Only HTTPS URLs are permitted".to_string());
    }

    let host = parsed
        .host_str()
        .ok_or_else(|| "URL must include a hostname".to_string())?;

    let lower = host.to_ascii_lowercase();
    if lower == "localhost" || lower.ends_with(".localhost") || lower.ends_with(".local") {
        return Err("Local hostnames are not permitted".to_string());
    }

    if let Ok(ip) = host.trim_matches(|c| c == '[' || c == ']').parse::<IpAddr>() {
        if is_disallowed_ip(ip) {
            return Err("Private or loopback IP addresses are not permitted".to_string());
        }
    }

    Ok(parsed)
}

pub fn validate_dns_config(config: &DnsConfig) -> Result<(), String> {
    let _ = resolve_endpoint(config)?;
    Ok(())
}

fn get_app_data_dir() -> PathBuf {
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        let dir = Path::new(&local_app_data).join("RoninPLEX");
        let _ = fs::create_dir_all(&dir);
        dir
    } else {
        PathBuf::from(".")
    }
}

fn get_dns_settings_path() -> PathBuf {
    get_app_data_dir().join("dns_settings.json")
}

fn load_dns_config() -> DnsConfig {
    let path = get_dns_settings_path();
    if path.exists() {
        if let Ok(content) = fs::read_to_string(&path) {
            if let Ok(cfg) = serde_json::from_str::<DnsConfig>(&content) {
                if validate_dns_config(&cfg).is_ok() {
                    return cfg;
                }
            }
        }
    }
    DnsConfig::default()
}

fn persist_dns_config(config: &DnsConfig) -> Result<(), String> {
    let path = get_dns_settings_path();
    let content = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Failed to serialize DNS settings: {}", e))?;
    fs::write(&path, content)
        .map_err(|e| format!("Failed to save DNS settings: {}", e))
}

fn get_webview2_local_state_path() -> Option<PathBuf> {
    let local_app_data = std::env::var_os("LOCALAPPDATA")?;
    Some(
        Path::new(&local_app_data)
            .join("com.roninplex.desktop")
            .join("EBWebView")
            .join("Local State"),
    )
}

pub fn sync_webview2_doh_local_state(config: &DnsConfig) -> Result<(), String> {
    let path = get_webview2_local_state_path()
        .ok_or_else(|| "LOCALAPPDATA is unavailable".to_string())?;

    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to ensure WebView2 directory: {}", e))?;
    }

    let mut root: serde_json::Value = if path.exists() {
        let raw = fs::read_to_string(&path).unwrap_or_else(|_| "{}".to_string());
        serde_json::from_str(&raw).unwrap_or_else(|_| serde_json::json!({}))
    } else {
        serde_json::json!({})
    };

    if !root.is_object() {
        root = serde_json::json!({});
    }

    let doh_obj = if !config.apply_to_webview || config.provider_id == "system" {
        serde_json::json!({
            "mode": "off",
            "templates": ""
        })
    } else {
        let endpoint = match resolve_endpoint(config)? {
            Some((ep, _)) => ep,
            None => String::new(),
        };
        let mode = if config.fallback_to_system {
            "automatic"
        } else {
            "secure"
        };
        serde_json::json!({
            "mode": mode,
            "templates": endpoint
        })
    };

    root["dns_over_https"] = doh_obj;
    let serialized = serde_json::to_string(&root)
        .map_err(|e| format!("Failed to serialize WebView2 Local State: {}", e))?;
    fs::write(&path, serialized)
        .map_err(|e| format!("Failed to write WebView2 Local State: {}", e))
}

pub fn apply_webview2_doh_startup() {
    let config = load_dns_config();
    if let Err(e) = sync_webview2_doh_local_state(&config) {
        eprintln!("[DoH] Could not sync WebView2 Local State on startup: {}", e);
    } else if config.apply_to_webview && config.provider_id != "system" {
        eprintln!(
            "[DoH] Applied WebView2 Secure DNS preference: provider={} fallback={}",
            config.provider_id, config.fallback_to_system
        );
    }
}

/// Build an RFC 8484 DNS wire-format query packet (RD=1, 1 question, class IN).
pub fn build_dns_query(domain: &str, qtype: u16) -> Result<Vec<u8>, String> {
    let trimmed = domain.trim().trim_end_matches('.');
    if trimmed.is_empty() || trimmed.len() > 253 {
        return Err("Invalid domain name length".to_string());
    }

    let mut packet = Vec::with_capacity(64);
    // Header (12 bytes): ID=0x0000 (recommended by RFC 8484), Flags=0x0100 (RD=1), QDCOUNT=1
    packet.extend_from_slice(&[
        0x00, 0x00, // ID
        0x01, 0x00, // Flags (recursion desired)
        0x00, 0x01, // QDCOUNT = 1
        0x00, 0x00, // ANCOUNT = 0
        0x00, 0x00, // NSCOUNT = 0
        0x00, 0x00, // ARCOUNT = 0
    ]);

    for label in trimmed.split('.') {
        let bytes = label.as_bytes();
        if bytes.is_empty() || bytes.len() > 63 {
            return Err("Invalid DNS label length".to_string());
        }
        packet.push(bytes.len() as u8);
        packet.extend_from_slice(bytes);
    }
    packet.push(0x00); // root label
    packet.extend_from_slice(&qtype.to_be_bytes());
    packet.extend_from_slice(&1u16.to_be_bytes()); // QCLASS = IN

    Ok(packet)
}

fn skip_dns_name(packet: &[u8], mut offset: usize) -> Result<usize, String> {
    let mut jumps = 0u8;
    loop {
        if offset >= packet.len() {
            return Err("Truncated DNS name".to_string());
        }
        let len = packet[offset];
        if len == 0 {
            return Ok(offset + 1);
        }
        // Compression pointer (top 2 bits = 11)
        if (len & 0xC0) == 0xC0 {
            if offset + 1 >= packet.len() {
                return Err("Truncated DNS compression pointer".to_string());
            }
            jumps += 1;
            if jumps > 16 {
                return Err("Too many DNS compression jumps".to_string());
            }
            return Ok(offset + 2);
        }
        if (len & 0xC0) != 0 {
            return Err("Invalid DNS label prefix".to_string());
        }
        offset += 1 + (len as usize);
        if offset > packet.len() {
            return Err("DNS label exceeds packet bounds".to_string());
        }
    }
}

/// Parse A (type 1) and AAAA (type 28) records and minimum TTL from an RFC 8484 DNS wire response.
pub fn parse_dns_response(packet: &[u8]) -> Result<(Vec<IpAddr>, u64), String> {
    if packet.len() < 12 {
        return Err("DNS response shorter than header".to_string());
    }

    let flags = u16::from_be_bytes([packet[2], packet[3]]);
    let rcode = flags & 0x000F;
    if rcode != 0 {
        return Err(format!("DNS server returned error rcode={}", rcode));
    }

    let qdcount = u16::from_be_bytes([packet[4], packet[5]]) as usize;
    let ancount = u16::from_be_bytes([packet[6], packet[7]]) as usize;

    let mut offset = 12;
    for _ in 0..qdcount {
        offset = skip_dns_name(packet, offset)?;
        if offset + 4 > packet.len() {
            return Err("Truncated DNS question section".to_string());
        }
        offset += 4; // QTYPE + QCLASS
    }

    let mut ips = Vec::new();
    let mut min_ttl: Option<u64> = None;

    for _ in 0..ancount {
        offset = skip_dns_name(packet, offset)?;
        if offset + 10 > packet.len() {
            return Err("Truncated DNS answer header".to_string());
        }
        let rtype = u16::from_be_bytes([packet[offset], packet[offset + 1]]);
        let ttl = u32::from_be_bytes([
            packet[offset + 4],
            packet[offset + 5],
            packet[offset + 6],
            packet[offset + 7],
        ]) as u64;
        let rdlength = u16::from_be_bytes([packet[offset + 8], packet[offset + 9]]) as usize;
        offset += 10;

        if offset + rdlength > packet.len() {
            return Err("Truncated DNS answer payload".to_string());
        }

        if rtype == 1 && rdlength == 4 {
            let ip = Ipv4Addr::new(
                packet[offset],
                packet[offset + 1],
                packet[offset + 2],
                packet[offset + 3],
            );
            ips.push(IpAddr::V4(ip));
            min_ttl = Some(min_ttl.map_or(ttl, |m| m.min(ttl)));
        } else if rtype == 28 && rdlength == 16 {
            let mut octets = [0u8; 16];
            octets.copy_from_slice(&packet[offset..offset + 16]);
            ips.push(IpAddr::V6(Ipv6Addr::from(octets)));
            min_ttl = Some(min_ttl.map_or(ttl, |m| m.min(ttl)));
        }

        offset += rdlength;
    }

    let clamped_ttl = min_ttl.unwrap_or(120).clamp(30, 3600);
    Ok((ips, clamped_ttl))
}

fn build_bootstrap_client(endpoint: &str, bootstrap_ips: &[IpAddr]) -> Result<reqwest::Client, String> {
    let parsed = reqwest::Url::parse(endpoint)
        .map_err(|_| format!("Invalid DoH endpoint URL: {}", endpoint))?;
    let host = parsed
        .host_str()
        .ok_or_else(|| "DoH endpoint missing host".to_string())?;
    let port = parsed.port_or_known_default().unwrap_or(443);

    let mut builder = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .user_agent("RoninPLEX-DoH/1.0");

    if !bootstrap_ips.is_empty() {
        let addrs: Vec<SocketAddr> = bootstrap_ips
            .iter()
            .map(|ip| SocketAddr::new(*ip, port))
            .collect();
        builder = builder.resolve_to_addrs(host, &addrs);
    }

    builder
        .build()
        .map_err(|e| format!("Failed to build DoH HTTP client: {}", e))
}

async fn doh_query_once(
    client: &reqwest::Client,
    endpoint: &str,
    domain: &str,
    qtype: u16,
) -> Result<(Vec<IpAddr>, u64), String> {
    let query_bytes = build_dns_query(domain, qtype)?;
    let resp = client
        .post(endpoint)
        .header(CONTENT_TYPE, "application/dns-message")
        .header(ACCEPT, "application/dns-message")
        .body(query_bytes)
        .send()
        .await
        .map_err(|e| format!("DoH request failed: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("DoH endpoint returned HTTP {}", resp.status()));
    }

    let body = resp
        .bytes()
        .await
        .map_err(|e| format!("Failed reading DoH response: {}", e))?;

    parse_dns_response(&body)
}

async fn resolve_with_config(
    resolver: &DohResolver,
    config: &DnsConfig,
    domain: &str,
) -> Result<Vec<IpAddr>, String> {
    if let Ok(ip) = domain.trim_matches(|c| c == '[' || c == ']').parse::<IpAddr>() {
        return Ok(vec![ip]);
    }

    let Some((endpoint, bootstrap_ips)) = resolve_endpoint(config)? else {
        let addrs = tokio::net::lookup_host((domain, 0))
            .await
            .map_err(|e| format!("System DNS lookup failed: {}", e))?;
        return Ok(addrs.map(|a| a.ip()).collect());
    };

    let cache_key = format!("{}|{}", endpoint, domain.to_ascii_lowercase());
    let now = Instant::now();
    let cached_client = if let Ok(guard) = resolver.inner.lock() {
        if guard.config == *config {
            if let Some(entry) = guard.cache.get(&cache_key) {
                if now < entry.expires_at && !entry.ips.is_empty() {
                    return Ok(entry.ips.clone());
                }
            }
        }
        guard.bootstrap_clients.get(&endpoint).cloned()
    } else {
        None
    };

    let client = match cached_client {
        Some(c) => c,
        None => {
            let built = build_bootstrap_client(&endpoint, &bootstrap_ips)?;
            if let Ok(mut guard) = resolver.inner.lock() {
                if guard.config == *config {
                    guard.bootstrap_clients.insert(endpoint.clone(), built.clone());
                }
            }
            built
        }
    };

    // Prefer IPv4 (A) to avoid broken ISP IPv6 routes, fall back to AAAA if no A records exist
    let doh_result = match doh_query_once(&client, &endpoint, domain, 1).await {
        Ok((ips, ttl)) if !ips.is_empty() => Ok((ips, ttl)),
        _ => doh_query_once(&client, &endpoint, domain, 28).await,
    };

    match doh_result {
        Ok((ips, ttl)) if !ips.is_empty() => {
            if let Ok(mut guard) = resolver.inner.lock() {
                if guard.config == *config {
                    guard.cache.insert(
                        cache_key,
                        DnsCacheEntry {
                            ips: ips.clone(),
                            expires_at: Instant::now() + Duration::from_secs(ttl),
                        },
                    );
                }
            }
            Ok(ips)
        }
        Err(e) if config.fallback_to_system => {
            eprintln!("[DoH] Query failed for {} ({}); falling back to system DNS", domain, e);
            let addrs = tokio::net::lookup_host((domain, 0))
                .await
                .map_err(|se| format!("DoH failed ({}) and system DNS failed ({})", e, se))?;
            Ok(addrs.map(|a| a.ip()).collect())
        }
        Ok(_) if config.fallback_to_system => {
            let addrs = tokio::net::lookup_host((domain, 0))
                .await
                .map_err(|se| format!("DoH returned no records and system DNS failed ({})", se))?;
            Ok(addrs.map(|a| a.ip()).collect())
        }
        Err(e) => Err(e),
        Ok(_) => Err(format!("No DNS records returned for {}", domain)),
    }
}

impl Resolve for DohResolver {
    fn resolve(&self, name: Name) -> Resolving {
        let resolver = self.clone();
        let host = name.as_str().to_string();
        Box::pin(async move {
            let config = resolver
                .inner
                .lock()
                .map(|g| g.config.clone())
                .unwrap_or_default();
            let ips = resolve_with_config(&resolver, &config, &host)
                .await
                .map_err(|e| -> Box<dyn Error + Send + Sync> { e.into() })?;
            let addrs: Vec<SocketAddr> = ips.into_iter().map(|ip| SocketAddr::new(ip, 0)).collect();
            let iter: Addrs = Box::new(addrs.into_iter());
            Ok(iter)
        })
    }
}

#[tauri::command]
pub fn get_dns_providers() -> Vec<DnsProviderInfo> {
    builtin_providers()
}

#[tauri::command]
pub fn get_dns_config(state: State<'_, DnsState>) -> DnsConfig {
    state.get_config()
}

#[tauri::command]
pub fn set_dns_config(config: DnsConfig, state: State<'_, DnsState>) -> Result<SetDnsConfigResponse, String> {
    state.set_config(config)
}

#[tauri::command]
pub async fn test_dns_config(
    config: Option<DnsConfig>,
    state: State<'_, DnsState>,
) -> Result<DnsTestResult, String> {
    let target_cfg = config.unwrap_or_else(|| state.get_config());
    let endpoint = match resolve_endpoint(&target_cfg) {
        Ok(Some((ep, _))) => ep,
        Ok(None) => "system".to_string(),
        Err(e) => {
            return Ok(DnsTestResult {
                ok: false,
                provider_id: target_cfg.provider_id,
                endpoint: target_cfg.custom_url,
                latency_ms: 0,
                resolved_ips: vec![],
                vidsrc_ips: vec![],
                tmdb_reachable: false,
                error: Some(e),
            });
        }
    };

    let test_resolver = Arc::new(DohResolver {
        inner: Arc::new(Mutex::new(DnsInner {
            config: target_cfg.clone(),
            cache: HashMap::new(),
            bootstrap_clients: HashMap::new(),
        })),
    });

    let started = Instant::now();
    let tmdb_res = resolve_with_config(&test_resolver, &target_cfg, "api.themoviedb.org").await;
    let latency_ms = started.elapsed().as_millis() as u64;

    let vidsrc_ips = resolve_with_config(&test_resolver, &target_cfg, "vidsrc.to")
        .await
        .unwrap_or_default()
        .into_iter()
        .map(|ip| ip.to_string())
        .collect::<Vec<_>>();

    match tmdb_res {
        Ok(ips) => {
            let client = reqwest::Client::builder()
                .dns_resolver(test_resolver)
                .timeout(Duration::from_secs(6))
                .build()
                .ok();
            let tmdb_reachable = if let Some(c) = client {
                c.head("https://api.themoviedb.org/3/configuration")
                    .send()
                    .await
                    .is_ok()
            } else {
                false
            };

            Ok(DnsTestResult {
                ok: tmdb_reachable && !ips.is_empty(),
                provider_id: target_cfg.provider_id,
                endpoint,
                latency_ms,
                resolved_ips: ips.into_iter().map(|ip| ip.to_string()).collect(),
                vidsrc_ips,
                tmdb_reachable,
                error: if tmdb_reachable {
                    None
                } else {
                    Some("DNS resolved, but HTTPS connection to TMDB failed.".to_string())
                },
            })
        }
        Err(e) => Ok(DnsTestResult {
            ok: false,
            provider_id: target_cfg.provider_id,
            endpoint,
            latency_ms,
            resolved_ips: vec![],
            vidsrc_ips,
            tmdb_reachable: false,
            error: Some(e),
        }),
    }
}

#[tauri::command]
pub async fn doh_fetch(
    req: DohFetchRequest,
    state: State<'_, DnsState>,
) -> Result<DohFetchResponse, String> {
    let parsed = validate_https_public_url(&req.url)?;
    let method_str = req.method.as_deref().unwrap_or("GET").to_ascii_uppercase();
    let method = match method_str.as_str() {
        "GET" => reqwest::Method::GET,
        "POST" => reqwest::Method::POST,
        "HEAD" => reqwest::Method::HEAD,
        _ => return Err(format!("Unsupported HTTP method: {}", method_str)),
    };

    let timeout = Duration::from_millis(req.timeout_ms.unwrap_or(8000).clamp(1000, 30000));
    let client = reqwest::Client::builder()
        .dns_resolver(state.resolver())
        .timeout(timeout)
        .user_agent("RoninPLEX/2.1.3")
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {}", e))?;

    let mut builder = client.request(method.clone(), parsed);
    if let Some(headers) = req.headers {
        for (k, v) in headers {
            if let (Ok(name), Ok(val)) = (
                reqwest::header::HeaderName::from_bytes(k.as_bytes()),
                reqwest::header::HeaderValue::from_str(&v),
            ) {
                builder = builder.header(name, val);
            }
        }
    }
    if let Some(body) = req.body {
        builder = builder.body(body);
    }

    let resp = builder
        .send()
        .await
        .map_err(|e| {
            if e.is_timeout() {
                "Request timed out".to_string()
            } else {
                format!("Network error: {}", e)
            }
        })?;

    let status = resp.status();
    let content_type = resp
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();

    let body = if method == reqwest::Method::HEAD {
        String::new()
    } else {
        resp.text()
            .await
            .map_err(|e| format!("Failed to read response body: {}", e))?
    };

    Ok(DohFetchResponse {
        ok: status.is_success(),
        status: status.as_u16(),
        status_text: status.canonical_reason().unwrap_or("").to_string(),
        body,
        content_type,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_build_dns_query_encodes_domain_and_qtype() {
        let q = build_dns_query("api.themoviedb.org", 1).unwrap();
        assert_eq!(q[2], 0x01); // RD
        assert_eq!(q[5], 0x01); // QDCOUNT=1
        assert_eq!(&q[12..16], &[3, b'a', b'p', b'i']);
        assert_eq!(&q[16..27], &[10, b't', b'h', b'e', b'm', b'o', b'v', b'i', b'e', b'd', b'b']);
        assert_eq!(&q[27..31], &[3, b'o', b'r', b'g']);
        assert_eq!(q[31], 0x00);
        assert_eq!(&q[32..36], &[0x00, 0x01, 0x00, 0x01]);
    }

    #[test]
    fn test_parse_dns_response_with_compression_pointer() {
        // Minimal response for example.com -> 93.184.216.34 (TTL 300)
        let packet: Vec<u8> = vec![
            0x00, 0x00, 0x81, 0x80, // ID, QR=1 RD=1 RA=1 NOERROR
            0x00, 0x01, 0x00, 0x01, // QDCOUNT=1, ANCOUNT=1
            0x00, 0x00, 0x00, 0x00, // NSCOUNT=0, ARCOUNT=0
            // Question: example.com
            7, b'e', b'x', b'a', b'm', b'p', b'l', b'e',
            3, b'c', b'o', b'm', 0,
            0x00, 0x01, 0x00, 0x01, // A IN
            // Answer: pointer to offset 12 (0xC00C)
            0xC0, 0x0C,
            0x00, 0x01, 0x00, 0x01, // A IN
            0x00, 0x00, 0x01, 0x2C, // TTL 300
            0x00, 0x04,             // RDLENGTH 4
            93, 184, 216, 34,
        ];
        let (ips, ttl) = parse_dns_response(&packet).unwrap();
        assert_eq!(ips, vec![IpAddr::V4(Ipv4Addr::new(93, 184, 216, 34))]);
        assert_eq!(ttl, 300);
    }

    #[test]
    fn test_validate_https_public_url_blocks_ssrf() {
        assert!(validate_https_public_url("https://cloudflare-dns.com/dns-query").is_ok());
        assert!(validate_https_public_url("http://cloudflare-dns.com/dns-query").is_err());
        assert!(validate_https_public_url("https://localhost/dns-query").is_err());
        assert!(validate_https_public_url("https://127.0.0.1/dns-query").is_err());
        assert!(validate_https_public_url("https://192.168.1.1/dns-query").is_err());
    }

    #[test]
    fn test_builtin_providers_include_core_options() {
        let ids: Vec<String> = builtin_providers().into_iter().map(|p| p.id).collect();
        for required in ["system", "cloudflare", "google", "quad9", "adguard", "controld", "opendns", "mullvad", "cleanbrowsing", "custom"] {
            assert!(ids.contains(&required.to_string()), "Missing provider {}", required);
        }
    }
}
