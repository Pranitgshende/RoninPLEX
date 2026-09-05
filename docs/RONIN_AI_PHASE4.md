# RONIN AI — PHASE 4: Real Local Model Runtime Integration

## Overview

Ronin AI Phase 4 establishes the real local-first inference runtime pipeline for RoninPLEX. Heavy neural inference is completely isolated from WebView2 and React UI threads using a loopback-bound micro-daemon architecture (`http://127.0.0.1:4174`).

The deterministic Ronin Core (`RoninCore`, `RoninSearch`, `RoninMemory`, `RoninRecommendations`, `RoninTools`) remains the absolute, authoritative layer of the application. The local language model acts strictly as a generative companion proposing actions that are validated through strict allowlists.

---

## Architectural Mandate: Model Agnosticism & Target Sizing

- **Long-term Production Target**: **~300M parameter model class** (ultra-lightweight, instant startup, sub-500 MB footprint, designed for seamless bundling with desktop application distribution).
- **Temporary Validation Model**: **Qwen2.5-1.5B-Instruct (GGUF, Q4_K_M)** (Apache 2.0 license, ~986 MB footprint, ~1.2 GB RAM/VRAM). Used strictly to validate the local inference/runtime pipeline, tool calling, and cancellation on real hardware.
- **Model Agnosticism**: The runtime architecture is parameter-size-agnostic. It is NOT designed around Qwen or 1.5B; it seamlessly discovers and hosts the future ~300M production model or any GGUF/ONNX placed in `%LOCALAPPDATA%/RoninPLEX/models/`.

---

## Key Pillars of Phase 4

### 1. Loopback Sidecar Architecture
- **Binding**: Strictly loopback only (`127.0.0.1:4174`). Non-loopback requests receive HTTP 403 Forbidden.
- **Thread Isolation**: Isolates model loading and token generation from WebView2 rendering, preventing frame drops during media playback.
- **Lifecycle Management**: Clean startup, health verification, and shutdown hooks prevent orphan processes upon application exit.

### 2. Model Discovery & Storage Conventions
- **Path**: `%LOCALAPPDATA%/RoninPLEX/models/` (Windows standard app data).
- **Zero Committed Weights**: Model files (`.gguf`, `.onnx`) are never bundled in git or frontend web assets.
- **Metadata Parsing**: Automatically inspects filename and file size to extract model format, quantization tags (`Q4_K_M`, `Q8_0`), estimated parameter size, and production target suitability.

### 3. Concurrency & Resource Safety
- **Single Active Generation Policy**: Enforces a strict one-generation lock. Superseded generation requests immediately abort previous in-flight generations via `AbortController`.
- **Timeouts & Cancellation**: Strict generation timeout (`timeoutMs: 30000` default) and instant cancellation on user navigation or tab close.
- **Non-blocking Startup**: The RoninPLEX UI renders and becomes interactive immediately (< 50ms) without awaiting sidecar or model loading. If no model is configured, the runtime cleanly reports `Local AI Unavailable`, allowing RoninCore to operate deterministically.

### 4. Untrusted Model Response & Tool Security
- **Untrusted Data Boundary**: All model generation output is treated as untrusted.
- **Structured Tool Proposal Parsing**: Proposed tool calls are parsed, structurally validated, and matched against `roninTools.isAllowedTool(name)`.
- **Zero OS / Shell Access**: Adversarial tool proposals (e.g. `arbitrary_exec_tool`, `shell`, `delete_file`, `exec_command`) are rejected with warnings and never executed.

### 5. UI Status Accuracy
The `RoninRuntimeStatusBadge` reflects exact runtime states:
- `Dev Mock`: Active adapter is `DevelopmentModelAdapter`.
- `Local AI Initializing`: Model or sidecar is initializing.
- `Local AI Ready`: Confirmed local model ready.
- `Local AI Unavailable`: Model weights missing or sidecar offline.
- `Fallback`: Operating under deterministic fallback mode.

---

## Verification & Test Metrics

- **TypeScript Compilation**: 0 errors (`npx tsc --noEmit`).
- **Baseline Test Suite**: 239/239 passing.
- **Phase 4 Tests Added**: 24 tests across 9 areas.
- **Total Test Suite**: 263/263 tests passing across 43 suites.
- **Production Build**: Successful bundle via `npm run build`.
