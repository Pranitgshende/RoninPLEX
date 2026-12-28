<#
.SYNOPSIS
  Stages official CPU-only Whisper.cpp (b4938) + Piper TTS (2023.11.14-2) voice assets
  into src-tauri/resources/voice/ for bundling inside the RoninPLEX Windows installer.

.DESCRIPTION
  Downloads only verified open-source (MIT) artifacts:
    - ggml-org/whisper.cpp b4938 (whisper-bin-x64.zip -> whisper-cli.exe + runtime DLLs)
    - ggml-org/whisper.cpp ggml-base.bin (141.10 MB multilingual model, supports --prompt)
    - rhasspy/piper 2023.11.14-2 (piper_windows_amd64.zip -> piper.exe + DLLs + espeak-ng-data)
    - rhasspy/piper-voices en_US-bryce-medium.onnx + .onnx.json (~60.6 MB neural voice)
  Skips files that already exist unless -Force is specified.
#>
[CmdletBinding()]
param(
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$RepoRoot = Split-Path -Parent $PSScriptRoot
$VoiceRoot = Join-Path $RepoRoot 'src-tauri\resources\voice'
$WhisperDir = Join-Path $VoiceRoot 'whisper'
$PiperDir = Join-Path $VoiceRoot 'piper'
$ModelsDir = Join-Path $VoiceRoot 'models'
$TempDir = Join-Path $VoiceRoot '_tmp_download'

New-Item -ItemType Directory -Force -Path $WhisperDir, $PiperDir, $ModelsDir, $TempDir | Out-Null

function Download-File {
  param(
    [string]$Url,
    [string]$Destination,
    [long]$MinBytes = 1024
  )
  if ((-not $Force) -and (Test-Path $Destination) -and ((Get-Item $Destination).Length -ge $MinBytes)) {
    Write-Host "[skip] Already staged: $Destination"
    return
  }
  Write-Host "[download] $Url -> $Destination"
  Invoke-WebRequest -Uri $Url -OutFile $Destination -MaximumRedirection 5 -UseBasicParsing
  $size = (Get-Item $Destination).Length
  if ($size -lt $MinBytes) {
    throw "Downloaded file too small ($size bytes): $Destination"
  }
  Write-Host ("[ok] {0:N2} MB -> {1}" -f ($size / 1MB), $Destination)
}

# 1. Whisper.cpp b4938 Windows x64 CPU runtime
$WhisperExe = Join-Path $WhisperDir 'whisper-cli.exe'
if ($Force -or -not (Test-Path $WhisperExe)) {
  $WhisperZip = Join-Path $TempDir 'whisper-bin-x64.zip'
  Download-File -Url 'https://github.com/ggml-org/whisper.cpp/releases/download/b4938/whisper-bin-x64.zip' -Destination $WhisperZip -MinBytes 1000000
  $WhisperExtract = Join-Path $TempDir 'whisper_extract'
  if (Test-Path $WhisperExtract) { Remove-Item -Recurse -Force $WhisperExtract }
  Expand-Archive -Path $WhisperZip -DestinationPath $WhisperExtract -Force

  $FoundExe = Get-ChildItem -Path $WhisperExtract -Recurse -Filter 'whisper-cli.exe' | Select-Object -First 1
  if (-not $FoundExe) { throw 'whisper-cli.exe not found inside whisper-bin-x64.zip' }
  $SrcDir = $FoundExe.Directory.FullName

  # Copy only required CLI executable + runtime DLLs (skip unneeded benchmark/server EXEs)
  Get-ChildItem -Path $SrcDir -File | Where-Object {
    $_.Name -eq 'whisper-cli.exe' -or $_.Extension -eq '.dll'
  } | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination (Join-Path $WhisperDir $_.Name) -Force
  }
  Write-Host "[ok] Staged whisper-cli.exe + runtime DLLs in $WhisperDir"
} else {
  Write-Host "[skip] Already staged: $WhisperExe"
}

# 2. Whisper ggml-base.bin (multilingual, supports --prompt vocabulary priming)
Download-File `
  -Url 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin' `
  -Destination (Join-Path $ModelsDir 'ggml-base.bin') `
  -MinBytes 100000000

# 3. Piper TTS 2023.11.14-2 Windows x64 runtime
$PiperExe = Join-Path $PiperDir 'piper.exe'
if ($Force -or -not (Test-Path $PiperExe)) {
  $PiperZip = Join-Path $TempDir 'piper_windows_amd64.zip'
  Download-File -Url 'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip' -Destination $PiperZip -MinBytes 10000000
  $PiperExtract = Join-Path $TempDir 'piper_extract'
  if (Test-Path $PiperExtract) { Remove-Item -Recurse -Force $PiperExtract }
  Expand-Archive -Path $PiperZip -DestinationPath $PiperExtract -Force

  $FoundPiper = Get-ChildItem -Path $PiperExtract -Recurse -Filter 'piper.exe' | Select-Object -First 1
  if (-not $FoundPiper) { throw 'piper.exe not found inside piper_windows_amd64.zip' }
  $PiperSrc = $FoundPiper.Directory.FullName

  Copy-Item -Path (Join-Path $PiperSrc '*') -Destination $PiperDir -Recurse -Force
  Write-Host "[ok] Staged piper.exe + DLLs + espeak-ng-data in $PiperDir"
} else {
  Write-Host "[skip] Already staged: $PiperExe"
}

# 4. Piper en_US-bryce-medium voice model + JSON config
Download-File `
  -Url 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/bryce/medium/en_US-bryce-medium.onnx' `
  -Destination (Join-Path $ModelsDir 'en_US-bryce-medium.onnx') `
  -MinBytes 50000000

Download-File `
  -Url 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/bryce/medium/en_US-bryce-medium.onnx.json' `
  -Destination (Join-Path $ModelsDir 'en_US-bryce-medium.onnx.json') `
  -MinBytes 1000

# Clean temporary archives so they don't get bundled into the installer
if (Test-Path $TempDir) { Remove-Item -Recurse -Force $TempDir }

$TotalBytes = (Get-ChildItem -Path $VoiceRoot -Recurse -File | Measure-Object -Property Length -Sum).Sum
Write-Host ("[done] Total staged voice payload: {0:N2} MB at {1}" -f ($TotalBytes / 1MB), $VoiceRoot)
