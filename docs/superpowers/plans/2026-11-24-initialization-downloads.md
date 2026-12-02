# Initialization downloads implementation plan

**Goal:** Run Subra on Windows and make first-run component/model downloads recoverable and visible.

**Architecture:** Keep existing sources and curl-based transfers. Share timeout/retry/resume behavior in a native download module. Preserve partial model data, verify installation success, and retain per-component UI errors.

**Tech stack:** Rust, Native Shell, TypeScript/TSX, PowerShell.

**Scope:** User authorized installing missing development tools, launching the app, and continuing the proposed initialization download improvements. Reuse this checkout and preserve existing no-console changes. No publish or push.

- [x] Install MinGW-w64 in the user's local application data and add its bin directory to user PATH; verify cargo check and launch Windows app.
- [x] Test then implement a shared curl downloader: connection/low-speed limits, bounded retries, resumable partial files with safe restart if unsupported, and reject empty downloads.
- [x] Use downloader for yt-dlp, Whisper archive, and models; verify extracted Whisper binary, quote Windows paths safely, and confirm installed components before reporting success.
- [x] Retain per-component outcomes, prevent overlapping setup runs, continue after individual failure, and show actionable retry state.
- [x] Run Rust tests and Native Shell checks/tests; launch and inspect the Windows app.
- [ ] Produce and test a new release package separately; CI now checks the packaged executable's GUI subsystem.

## Verification

Local HTTP fixture tests exercise interrupted/resumed transfers and servers without range support, empty responses, and HTTP errors. Windows process tests check no console window and preserved output. Native Shell tests cover navigation and setup controls. Record actual build/start results and limitations.

## Results

- MinGW-w64 installed under `%LOCALAPPDATA%/SubraDevTools/mingw64`; gcc and dlltool verified, user PATH updated.
- `cargo test --offline --locked --lib --test downloads`: 14 tests passed after fixing the fixture's accepted sockets to use blocking reads on Windows.
- `nsh test`: 17 passed, 0 failed, including UI navigation.
- `nsh check`: passed after the final native/UI changes.
- Windows development app started using a hidden CLI process, with logs under `%LOCALAPPDATA%/SubraDevTools/logs`; the visible Subra window was inspected and displayed a live Tiny-model transfer counter.
- Existing compressed model partial file is 574041195 bytes, matching the source's reported length. A local fixture verifies accepting a complete partial when a server returns Content-Range on HTTP 416.
- The framework's generated Windows app runner uses `windows_subsystem = "windows"`. No new release package was produced in this session. Avoid restarting the running development host during its active model transfer.
