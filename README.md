# Subra

**Website:** https://video.aipicks.dev ([中文官网](https://video.aipicks.dev/zh/))

Cross-platform native video library, `yt-dlp` downloader, local Whisper speech recognition, and AI bilingual subtitle translator — built with **Native Shell (`nsh`)** (Rust + TSX).

## Features

- **Local Video Library**: Plain folder-per-video structure (`item.json`, `cover.jpg`, `subtitles.srt`, `summary.md`), FFmpeg metadata & cover extraction, native `<Video>` playback with resume, speed control, and keyboard shortcuts (`Space`, `←/→`, `↑/↓`, `[/]`, `Esc`).
- **YouTube & X Downloads**: Built-in `yt-dlp` metadata preview and one-click download with quality selector, auto-subtitles, and HTTP/SOCKS proxy support.
- **Local Whisper Transcription**: Metal GPU-accelerated `whisper-cli` with real-time progress bar and live sentence-by-sentence streaming subtitles.
- **AI Subtitle Translation & Summary**: Concurrent OpenAI-compatible batch translation (19 built-in providers + custom headers), persistent translation cache, bilingual `.srt` / `.vtt` / `.txt` export, and one-click AI video summary (`summary.md`).
- **Cross-Platform Component Setup**: Automatic startup health check and one-click installer for `yt-dlp`, `FFmpeg`, `whisper-cli`, and Whisper GGML models on macOS and Windows.

## Development

```bash
# Install Native Shell CLI
curl -fsSL https://nsh.dev/install.sh | sh

# Run macOS desktop app
nsh run

# Type-check & test
nsh check
nsh test
```

### Windows development

Install Rust (the `x86_64-pc-windows-gnu` toolchain needs MinGW-w64's `gcc` and `dlltool` on PATH) and Native Shell. In PowerShell:

```powershell
cd D:\arbpro\subra
nsh run --target windows
```

The development command keeps a terminal open for logs. Packaged `Subra.exe` uses the Windows GUI subsystem; background downloads, extraction, detection, and transcription run without creating console windows.

Initialization downloads retry transient errors and stop stalled connections. Failed model transfers retain `.part` files and resume when retried. Settings → General keeps component errors visible and offers Retry; Install All continues with other components after a failure.

To exercise downloads against a local HTTP fixture without downloading large models:

```powershell
cargo test --test downloads -- --test-threads=1
```

## Packaging

```bash
# macOS (.app)
nsh package --target macos --arch arm64 --out dist

# Windows (.exe + .zip)
nsh package --target windows --out dist
```

For a Windows x64 installer with per-user installation, Start Menu shortcuts
and an uninstaller, install NSIS and run:

```powershell
./scripts/package-windows.ps1
```

The script runs the download/process tests as a GUI executable, checks the app,
builds the release package, rejects console executables, and creates
`dist/windows/Subra-1.0.0-windows-x64-Setup.exe`, a portable ZIP and SHA-256
checksums. Supply `-NsisPath` if `makensis.exe` is not installed in a standard
location. Shortcuts launch `Subra.exe` directly; no terminal launcher is used.
Uninstalling retains settings, video libraries and downloaded models.

Pushing a `v*` tag triggers [GitHub Actions](.github/workflows/release.yml) to automatically build and publish macOS (`arm64`) and Windows (`x64`) release archives to GitHub Releases.
