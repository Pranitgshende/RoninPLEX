/**
 * RONIN CORE v1.2 — Local Model Discovery & Registry
 *
 * Scans, verifies, and catalogs locally available models from %LOCALAPPDATA%/RoninPLEX/models/.
 *
 * ARCHITECTURAL MANDATES:
 * - Completely model-agnostic and parameter-size-agnostic.
 * - Supports the ~300M parameter production target for Ronin, as well as temporary validation
 *   models (such as Qwen 1.5B GGUF) used strictly to verify the runtime pipeline.
 * - Zero model weights are committed to git or bundled in the frontend assets.
 * - Safely operates in both Node.js (sidecar/test) and browser/WebView2 environments.
 */

import { RoninModelInfo } from '../RoninTypes';

export interface DiscoveredModel {
  id: string;
  name: string;
  filename: string;
  path: string;
  format: 'gguf' | 'onnx' | 'custom';
  sizeBytes: number;
  quantization: string;
  estimatedParameters: string;
  isProductionTarget: boolean;
  modifiedTime?: number;
}

export class RoninModelDiscovery {
  private cachedModels: DiscoveredModel[] = [];
  private lastScanTime: number = 0;
  private customDirectory?: string;

  constructor(customDirectory?: string) {
    this.customDirectory = customDirectory;
  }

  /**
   * Resolves the canonical model storage directory on the host machine.
   * Conceptually: %LOCALAPPDATA%/RoninPLEX/models/ on Windows.
   */
  public getDefaultModelDirectory(): string {
    if (this.customDirectory) {
      return this.customDirectory;
    }

    if (typeof process !== 'undefined' && process.env) {
      const localAppData = process.env.LOCALAPPDATA;
      if (localAppData) {
        return `${localAppData}\\RoninPLEX\\models`;
      }
      const home = process.env.USERPROFILE || process.env.HOME;
      if (home) {
        return `${home}/.roninplex/models`;
      }
    }

    return '%LOCALAPPDATA%/RoninPLEX/models';
  }

  /**
   * Parses model filename and size into structured, parameter-agnostic metadata.
   */
  public parseModelMetadata(filename: string, sizeBytes: number = 0, fullPath?: string): DiscoveredModel {
    const cleanName = filename.toLowerCase();
    const format: 'gguf' | 'onnx' | 'custom' = cleanName.endsWith('.gguf')
      ? 'gguf'
      : cleanName.endsWith('.onnx')
      ? 'onnx'
      : 'custom';

    // Extract quantization tag if present (e.g. q4_k_m, q8_0, q4_0, f16)
    const quantMatch = cleanName.match(/(q[0-9]_[a-z0-9_]+|f16|f32|bf16)/i);
    const quantization = quantMatch ? quantMatch[1].toUpperCase() : 'Unknown';

    // Estimate parameter count from filename tags or file size
    let estimatedParameters = 'Unknown';
    let isProductionTarget = false;

    if (cleanName.includes('300m') || (sizeBytes > 0 && sizeBytes < 400 * 1024 * 1024)) {
      estimatedParameters = '300M';
      isProductionTarget = true;
    } else if (cleanName.includes('1.5b') || cleanName.includes('1b5')) {
      estimatedParameters = '1.5B (Validation)';
    } else if (cleanName.includes('1b')) {
      estimatedParameters = '1B (Validation)';
    } else if (cleanName.includes('2b')) {
      estimatedParameters = '2B (Validation)';
    } else if (cleanName.includes('3b')) {
      estimatedParameters = '3B (Validation)';
    } else if (sizeBytes > 0) {
      const mb = sizeBytes / (1024 * 1024);
      if (mb <= 450) {
        estimatedParameters = '~300M';
        isProductionTarget = true;
      } else if (mb <= 1200) {
        estimatedParameters = '~1B-1.5B';
      } else {
        estimatedParameters = '~2B-3B';
      }
    }

    const resolvedPath = fullPath || `${this.getDefaultModelDirectory()}\\${filename}`;
    const id = `local-${filename.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

    return {
      id,
      name: filename.replace(/\.[^/.]+$/, ''),
      filename,
      path: resolvedPath,
      format,
      sizeBytes,
      quantization,
      estimatedParameters,
      isProductionTarget,
    };
  }

  /**
   * Scans local filesystem if in Node.js environment; returns cached or empty list safely otherwise.
   */
  public async discoverModels(forceRescan: boolean = false): Promise<DiscoveredModel[]> {
    const now = Date.now();
    if (!forceRescan && this.cachedModels.length > 0 && now - this.lastScanTime < 10000) {
      return [...this.cachedModels];
    }

    const models: DiscoveredModel[] = [];

    if (typeof process !== 'undefined' && typeof require !== 'undefined') {
      try {
        const fs = require('fs');
        const path = require('path');
        const dir = this.getDefaultModelDirectory();

        if (fs.existsSync(dir)) {
          const entries = fs.readdirSync(dir);
          for (const entry of entries) {
            if (typeof entry === 'string' && (entry.endsWith('.gguf') || entry.endsWith('.onnx'))) {
              const fullPath = path.join(dir, entry);
              try {
                const stat = fs.statSync(fullPath);
                if (stat.isFile()) {
                  const meta = this.parseModelMetadata(entry, stat.size, fullPath);
                  meta.modifiedTime = stat.mtimeMs;
                  models.push(meta);
                }
              } catch {
                // Ignore unreadable file entries
              }
            }
          }
        }
      } catch (err) {
        // Safe boundary: filesystem inspection failure must never crash RoninPLEX
        console.warn('[RoninModelDiscovery] Could not scan local model directory:', err);
      }
    }

    this.cachedModels = models;
    this.lastScanTime = now;
    return [...this.cachedModels];
  }

  /**
   * Returns metadata for the active or best candidate model.
   * Prioritizes the 300M production target when available, then validation models.
   */
  public getBestCandidateModel(): DiscoveredModel | null {
    if (this.cachedModels.length === 0) {
      return null;
    }

    // 1. Look for 300M production target first
    const prodTarget = this.cachedModels.find(m => m.isProductionTarget);
    if (prodTarget) return prodTarget;

    // 2. Look for any GGUF model
    const gguf = this.cachedModels.find(m => m.format === 'gguf');
    if (gguf) return gguf;

    return this.cachedModels[0];
  }

  /**
   * Maps a DiscoveredModel to the public RoninModelInfo interface.
   */
  public toModelInfo(model: DiscoveredModel): RoninModelInfo {
    return {
      id: model.id,
      name: model.name,
      format: model.format,
      path: model.path,
      quantization: model.quantization,
      runtimeType: 'sidecar',
      estimatedMemoryRequirementMb: Math.round((model.sizeBytes || 1024 * 1024 * 1024) / (1024 * 1024) * 1.3),
      capabilities: {
        chat: true,
        tools: true,
        streaming: true,
      },
    };
  }

  /**
   * Clears discovered cache.
   */
  public clearCache(): void {
    this.cachedModels = [];
    this.lastScanTime = 0;
  }
}

export const roninModelDiscovery = new RoninModelDiscovery();
