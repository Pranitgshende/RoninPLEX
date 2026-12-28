use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};
use uuid::Uuid;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const MAX_WAV_BYTES: usize = 15 * 1024 * 1024; // 15 MB safety guard (~8 minutes of 16kHz mono PCM)
const MAX_TTS_CHARS: usize = 600;
const MAX_PROMPT_CHARS: usize = 650;

pub const DEFAULT_RONIN_PROMPT: &str =
    "RoninPLEX, Ronin, play, pause, resume, stop, unpause, next episode, previous episode, \
skip forward 30 seconds, skip back 10 seconds, watchlist, show my watch list, library stats, \
action movies, sci-fi anime, Christopher Nolan, Denis Villeneuve, Breaking Bad, One Piece, \
Dune Part Two, Oppenheimer, Interstellar, Inception, Jujutsu Kaisen, Kimetsu no Yaiba, \
Demon Slayer, Chainsaw Man, Attack on Titan, Frieren, Steins Gate, Cowboy Bebop, Spirited Away, \
Suzume, Severance, Arcane, Fallout, Chernobyl, subtitles, captions, home page, discover, settings.";

#[derive(Default)]
pub struct VoiceState {
    active_tts_pid: Arc<Mutex<Option<u32>>>,
    cancel_gen: Arc<AtomicU64>,
}

impl VoiceState {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn cancel_active_tts(&self) -> bool {
        self.cancel_gen.fetch_add(1, Ordering::SeqCst);
        let pid_opt = self.active_tts_pid.lock().ok().and_then(|mut g| g.take());
        if let Some(pid) = pid_opt {
            kill_pid(pid);
            return true;
        }
        false
    }
}

pub fn kill_active_tts_on_exit(app: &AppHandle) {
    if let Some(state) = app.try_state::<VoiceState>() {
        let _ = state.cancel_active_tts();
    }
}

fn kill_pid(pid: u32) {
    #[cfg(windows)]
    {
        let mut cmd = Command::new("taskkill");
        cmd.args(["/F", "/T", "/PID", &pid.to_string()])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW);
        let _ = cmd.status();
    }
    #[cfg(not(windows))]
    {
        let _ = Command::new("kill")
            .args(["-9", &pid.to_string()])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct VoiceStatus {
    pub whisper_available: bool,
    pub piper_available: bool,
    pub sapi_available: bool,
    pub bundled: bool,
    pub whisper_model: Option<String>,
    pub piper_voice: Option<String>,
    pub resource_root: Option<String>,
    pub threads: usize,
}

#[derive(Debug, Clone, Deserialize)]
pub struct TranscribeRequest {
    pub wav_base64: String,
    pub prompt: Option<String>,
    pub language: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct TranscribeResponse {
    pub ok: bool,
    pub text: String,
    pub is_blank: bool,
    pub latency_ms: u64,
    pub model_name: String,
    pub prompt_chars: usize,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SynthesizeRequest {
    pub text: String,
    pub engine: Option<String>, // "piper" | "sapi"
}

#[derive(Debug, Clone, Serialize)]
pub struct SynthesizeResponse {
    pub ok: bool,
    pub cancelled: bool,
    pub audio_base64: String,
    pub mime_type: String,
    pub engine: String,
    pub latency_ms: u64,
}

struct ResolvedVoicePaths {
    root: PathBuf,
    bundled: bool,
    whisper_exe: PathBuf,
    whisper_model: PathBuf,
    piper_exe: PathBuf,
    piper_dir: PathBuf,
    piper_model: PathBuf,
    piper_config: PathBuf,
}

fn candidate_voice_roots(app: &AppHandle) -> Vec<(PathBuf, bool)> {
    let mut out = Vec::new();
    if let Ok(res_dir) = app.path().resource_dir() {
        out.push((res_dir.join("voice"), true));
        out.push((res_dir.join("resources").join("voice"), true));
    }
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(dir) = exe_path.parent() {
            out.push((dir.join("voice"), true));
            out.push((dir.join("resources").join("voice"), true));
        }
    }
    // Dev mode fallback (cargo / tauri dev)
    let dev_root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("resources")
        .join("voice");
    out.push((dev_root, false));

    // User override fallback (%LOCALAPPDATA%\RoninPLEX\voice)
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        out.push((Path::new(&local_app_data).join("RoninPLEX").join("voice"), false));
    }
    out
}

fn resolve_voice_paths(app: &AppHandle) -> ResolvedVoicePaths {
    let candidates = candidate_voice_roots(app);
    for (root, bundled) in &candidates {
        let whisper_exe = root.join("whisper").join("whisper-cli.exe");
        let piper_exe = root.join("piper").join("piper.exe");
        let whisper_model = root.join("models").join("ggml-base.bin");
        let piper_model = root.join("models").join("en_US-bryce-medium.onnx");
        let piper_config = root.join("models").join("en_US-bryce-medium.onnx.json");
        if whisper_exe.exists() || piper_exe.exists() || whisper_model.exists() || piper_model.exists() {
            return ResolvedVoicePaths {
                root: root.clone(),
                bundled: *bundled,
                whisper_exe,
                whisper_model,
                piper_exe,
                piper_dir: root.join("piper"),
                piper_model,
                piper_config,
            };
        }
    }

    let (fallback_root, bundled) = candidates
        .into_iter()
        .next()
        .unwrap_or_else(|| (PathBuf::from("voice"), false));
    ResolvedVoicePaths {
        piper_dir: fallback_root.join("piper"),
        whisper_exe: fallback_root.join("whisper").join("whisper-cli.exe"),
        whisper_model: fallback_root.join("models").join("ggml-base.bin"),
        piper_exe: fallback_root.join("piper").join("piper.exe"),
        piper_model: fallback_root.join("models").join("en_US-bryce-medium.onnx"),
        piper_config: fallback_root.join("models").join("en_US-bryce-medium.onnx.json"),
        root: fallback_root,
        bundled,
    }
}

fn voice_temp_dir() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(|p| PathBuf::from(p).join("RoninPLEX").join("voice_tmp"))
        .unwrap_or_else(|| std::env::temp_dir().join("roninplex_voice_tmp"));
    let _ = fs::create_dir_all(&base);
    base
}

fn recommended_threads() -> usize {
    std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4)
        .saturating_sub(1)
        .clamp(1, 6)
}

fn sanitize_transcript(raw: &str) -> String {
    let mut text = raw.replace('\r', " ").replace('\n', " ");
    for marker in ["[BLANK_AUDIO]", "[blank_audio]", "(silence)", "[SILENCE]", "[Music]", "[music]"] {
        text = text.replace(marker, " ");
    }
    let collapsed = text.split_whitespace().collect::<Vec<_>>().join(" ");
    collapsed.trim_matches('"').trim().to_string()
}

fn sanitize_tts_text(raw: &str) -> String {
    let filtered: String = raw
        .chars()
        .filter(|c| !c.is_control() || *c == ' ' || *c == '\n')
        .collect();
    let collapsed = filtered.split_whitespace().collect::<Vec<_>>().join(" ");
    collapsed.chars().take(MAX_TTS_CHARS).collect()
}

fn build_prompt(extra: Option<&str>) -> String {
    let base = DEFAULT_RONIN_PROMPT.trim_end_matches('.');
    let Some(raw_extra) = extra else {
        return format!("{}.", base);
    };
    let clean_extra: String = raw_extra
        .chars()
        .filter(|c| !c.is_control() && *c != ':')
        .collect();
    let clean_extra = clean_extra.trim().trim_matches('.');
    if clean_extra.is_empty() {
        return format!("{}.", base);
    }
    let combined = format!("{}, {}.", base, clean_extra);
    if combined.len() <= MAX_PROMPT_CHARS {
        return combined;
    }
    let truncated: String = combined.chars().take(MAX_PROMPT_CHARS - 1).collect();
    format!("{}.", truncated.trim_end_matches([',', ' ', '.']))
}

// ============================================================================
// Pure-Rust Base64 Encoder / Decoder (zero extra Cargo dependencies)
// ============================================================================

const B64_TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn b64_encode(input: &[u8]) -> String {
    let mut out = String::with_capacity((input.len() + 2) / 3 * 4);
    let mut i = 0;
    while i < input.len() {
        let b0 = input[i] as u32;
        let b1 = if i + 1 < input.len() { input[i + 1] as u32 } else { 0 };
        let b2 = if i + 2 < input.len() { input[i + 2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(B64_TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(B64_TABLE[((triple >> 12) & 0x3F) as usize] as char);
        out.push(if i + 1 < input.len() {
            B64_TABLE[((triple >> 6) & 0x3F) as usize] as char
        } else {
            '='
        });
        out.push(if i + 2 < input.len() {
            B64_TABLE[(triple & 0x3F) as usize] as char
        } else {
            '='
        });
        i += 3;
    }
    out
}

fn b64_val(b: u8) -> Result<u8, String> {
    match b {
        b'A'..=b'Z' => Ok(b - b'A'),
        b'a'..=b'z' => Ok(b - b'a' + 26),
        b'0'..=b'9' => Ok(b - b'0' + 52),
        b'+' => Ok(62),
        b'/' => Ok(63),
        _ => Err(format!("Invalid base64 byte: {}", b)),
    }
}

fn b64_decode(input: &str) -> Result<Vec<u8>, String> {
    let cleaned: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if cleaned.len() % 4 != 0 {
        return Err("Invalid base64 length".to_string());
    }
    let mut out = Vec::with_capacity(cleaned.len() / 4 * 3);
    for chunk in cleaned.chunks_exact(4) {
        let a = b64_val(chunk[0])?;
        let b = b64_val(chunk[1])?;
        out.push((a << 2) | (b >> 4));
        if chunk[2] != b'=' {
            let c = b64_val(chunk[2])?;
            out.push(((b & 0x0F) << 4) | (c >> 2));
            if chunk[3] != b'=' {
                let d = b64_val(chunk[3])?;
                out.push(((c & 0x03) << 6) | d);
            }
        }
    }
    Ok(out)
}

// ============================================================================
// Tauri IPC Commands
// ============================================================================

#[tauri::command]
pub fn get_voice_status(app: AppHandle) -> VoiceStatus {
    let paths = resolve_voice_paths(&app);
    let whisper_available = paths.whisper_exe.exists() && paths.whisper_model.exists();
    let piper_available = paths.piper_exe.exists()
        && paths.piper_model.exists()
        && paths.piper_config.exists();
    VoiceStatus {
        whisper_available,
        piper_available,
        sapi_available: cfg!(windows),
        bundled: paths.bundled,
        whisper_model: whisper_available.then(|| "ggml-base.bin".to_string()),
        piper_voice: piper_available.then(|| "en_US-bryce-medium".to_string()),
        resource_root: Some(paths.root.to_string_lossy().to_string()),
        threads: recommended_threads(),
    }
}

#[tauri::command]
pub async fn transcribe_audio(
    app: AppHandle,
    req: TranscribeRequest,
) -> Result<TranscribeResponse, String> {
    let paths = resolve_voice_paths(&app);
    if !paths.whisper_exe.exists() || !paths.whisper_model.exists() {
        return Err("Offline Whisper STT assets are missing from the app bundle.".to_string());
    }

    let wav_bytes = b64_decode(&req.wav_base64)?;
    if wav_bytes.len() < 44 || wav_bytes.len() > MAX_WAV_BYTES {
        return Err(format!(
            "Invalid audio clip size ({} bytes). Expected a short 16 kHz mono WAV clip.",
            wav_bytes.len()
        ));
    }
    if &wav_bytes[0..4] != b"RIFF" || &wav_bytes[8..12] != b"WAVE" {
        return Err("Audio payload is not a valid RIFF/WAVE file.".to_string());
    }

    let prompt = build_prompt(req.prompt.as_deref());
    let prompt_chars = prompt.len();
    let language = req
        .language
        .as_deref()
        .map(str::trim)
        .filter(|l| !l.is_empty() && l.len() <= 8)
        .unwrap_or("en")
        .to_string();
    let threads = recommended_threads();

    tokio::task::spawn_blocking(move || {
        let start = Instant::now();
        let tmp_wav = voice_temp_dir().join(format!("ronin_stt_{}.wav", Uuid::new_v4()));
        fs::write(&tmp_wav, &wav_bytes).map_err(|e| format!("Failed to stage audio: {}", e))?;

        let mut cmd = Command::new(&paths.whisper_exe);
        cmd.arg("-m")
            .arg(&paths.whisper_model)
            .arg("-f")
            .arg(&tmp_wav)
            .arg("-t")
            .arg(threads.to_string())
            .arg("-l")
            .arg(&language)
            .arg("-nt")
            .arg("-np")
            .arg("-tp")
            .arg("0.0")
            .arg("-tpi")
            .arg("0.0")
            .arg("--prompt")
            .arg(&prompt)
            .current_dir(paths.whisper_exe.parent().unwrap_or(&paths.root))
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let output_res = cmd.output();
        let _ = fs::remove_file(&tmp_wav);

        let output = output_res.map_err(|e| format!("Failed to run whisper-cli.exe: {}", e))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Whisper transcription failed: {}", stderr.trim()));
        }

        let raw_stdout = String::from_utf8_lossy(&output.stdout);
        let text = sanitize_transcript(&raw_stdout);
        let is_blank = text.is_empty();

        Ok(TranscribeResponse {
            ok: true,
            text,
            is_blank,
            latency_ms: start.elapsed().as_millis() as u64,
            model_name: "ggml-base.bin".to_string(),
            prompt_chars,
        })
    })
    .await
    .map_err(|e| format!("STT task panicked: {}", e))?
}

#[tauri::command]
pub async fn synthesize_speech(
    app: AppHandle,
    state: State<'_, VoiceState>,
    req: SynthesizeRequest,
) -> Result<SynthesizeResponse, String> {
    let clean_text = sanitize_tts_text(&req.text);
    if clean_text.is_empty() {
        return Ok(SynthesizeResponse {
            ok: true,
            cancelled: false,
            audio_base64: String::new(),
            mime_type: "audio/wav".to_string(),
            engine: "none".to_string(),
            latency_ms: 0,
        });
    }

    // Interrupt any currently running synthesis before starting the next one
    let _ = state.cancel_active_tts();
    let my_gen = state.cancel_gen.load(Ordering::SeqCst);
    let pid_slot = state.active_tts_pid.clone();
    let cancel_gen = state.cancel_gen.clone();

    let paths = resolve_voice_paths(&app);
    let requested = req.engine.as_deref().unwrap_or("piper").to_lowercase();
    let piper_ready =
        paths.piper_exe.exists() && paths.piper_model.exists() && paths.piper_config.exists();
    let use_piper = requested != "sapi" && piper_ready;

    if !use_piper && !cfg!(windows) {
        return Err("No TTS backend is available on this platform.".to_string());
    }

    let engine_used = if use_piper { "piper" } else { "sapi" }.to_string();

    tokio::task::spawn_blocking(move || {
        let start = Instant::now();
        let tmp_wav = voice_temp_dir().join(format!("ronin_tts_{}.wav", Uuid::new_v4()));

        let spawn_res = if use_piper {
            let mut cmd = Command::new(&paths.piper_exe);
            cmd.arg("--model")
                .arg(&paths.piper_model)
                .arg("--config")
                .arg(&paths.piper_config)
                .arg("--espeak_data")
                .arg(paths.piper_dir.join("espeak-ng-data"))
                .arg("--output_file")
                .arg(&tmp_wav)
                .current_dir(&paths.piper_dir)
                .stdin(Stdio::piped())
                .stdout(Stdio::null())
                .stderr(Stdio::piped());
            #[cfg(windows)]
            cmd.creation_flags(CREATE_NO_WINDOW);
            cmd.spawn()
        } else {
            // Safe Windows SAPI fallback: text arrives via STDIN (zero script injection)
            let ps_script = format!(
                "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Speech; \
                 $t=[Console]::In.ReadToEnd(); $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; \
                 $s.SetOutputToWaveFile('{}'); $s.Speak($t); $s.Dispose()",
                tmp_wav.to_string_lossy().replace('\'', "''")
            );
            let mut cmd = Command::new("powershell.exe");
            cmd.args(["-NoProfile", "-NonInteractive", "-Command", &ps_script])
                .stdin(Stdio::piped())
                .stdout(Stdio::null())
                .stderr(Stdio::piped());
            #[cfg(windows)]
            cmd.creation_flags(CREATE_NO_WINDOW);
            cmd.spawn()
        };

        let mut child = match spawn_res {
            Ok(c) => c,
            Err(e) => {
                let _ = fs::remove_file(&tmp_wav);
                return Err(format!("Failed to launch {} TTS: {}", engine_used, e));
            }
        };

        let child_pid = child.id();
        if let Ok(mut slot) = pid_slot.lock() {
            *slot = Some(child_pid);
        }

        if let Some(mut stdin) = child.stdin.take() {
            let _ = stdin.write_all(clean_text.as_bytes());
            let _ = stdin.flush();
        }

        let output_res = child.wait_with_output();

        // Clear pid slot only if it still points to us
        if let Ok(mut slot) = pid_slot.lock() {
            if *slot == Some(child_pid) {
                *slot = None;
            }
        }

        if cancel_gen.load(Ordering::SeqCst) != my_gen {
            let _ = fs::remove_file(&tmp_wav);
            return Ok(SynthesizeResponse {
                ok: true,
                cancelled: true,
                audio_base64: String::new(),
                mime_type: "audio/wav".to_string(),
                engine: engine_used,
                latency_ms: start.elapsed().as_millis() as u64,
            });
        }

        let output = match output_res {
            Ok(o) => o,
            Err(e) => {
                let _ = fs::remove_file(&tmp_wav);
                return Err(format!("{} TTS wait failed: {}", engine_used, e));
            }
        };

        if !output.status.success() {
            let _ = fs::remove_file(&tmp_wav);
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("{} TTS failed: {}", engine_used, stderr.trim()));
        }

        let wav_bytes = match fs::read(&tmp_wav) {
            Ok(b) => b,
            Err(e) => {
                let _ = fs::remove_file(&tmp_wav);
                return Err(format!("Failed to read synthesized WAV: {}", e));
            }
        };
        let _ = fs::remove_file(&tmp_wav);

        Ok(SynthesizeResponse {
            ok: true,
            cancelled: false,
            audio_base64: b64_encode(&wav_bytes),
            mime_type: "audio/wav".to_string(),
            engine: engine_used,
            latency_ms: start.elapsed().as_millis() as u64,
        })
    })
    .await
    .map_err(|e| format!("TTS task panicked: {}", e))?
}

#[tauri::command]
pub fn stop_voice_tts(state: State<'_, VoiceState>) -> bool {
    state.cancel_active_tts()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_base64_roundtrip() {
        let samples: [&[u8]; 4] = [b"", b"f", b"fo", b"RoninPLEX WAV header!"];
        for s in samples {
            let enc = b64_encode(s);
            let dec = b64_decode(&enc).unwrap();
            assert_eq!(dec.as_slice(), s);
        }
    }

    #[test]
    fn test_sanitize_transcript_strips_blank_audio() {
        assert_eq!(sanitize_transcript("  [BLANK_AUDIO]\n"), "");
        assert_eq!(sanitize_transcript("[Music] Play Dune Part Two!"), "Play Dune Part Two!");
    }

    #[test]
    fn test_build_prompt_is_flat_and_bounded() {
        let p = build_prompt(Some("My Watchlist: Arcane: Season 2"));
        assert!(p.ends_with('.'));
        assert!(!p.contains(':'));
        assert!(p.len() <= MAX_PROMPT_CHARS);
    }
}
