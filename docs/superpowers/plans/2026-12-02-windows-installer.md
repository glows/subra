# Windows installer delivery

**Goal:** Deliver a Windows x64 Setup.exe and verify that opening the installed app and downloading speech models do not open terminal windows.

**Approach:** Build the current native Rust/TSX application with NSH, wrap the packaged application in a per-user NSIS installer, and create shortcuts directly to the GUI executable. Keep the existing CREATE_NO_WINDOW background-process factory. Preserve all existing source changes.

- [x] Run download/background-process regression tests as a GUI test process, plus NSH checks.
- [x] Build the Windows release app and check its PE GUI subsystem and DLL imports.
- [x] Add reproducible NSIS installer/build scripts with per-user installation, shortcuts and uninstall registration.
- [x] Build Setup.exe; install per user, verify all installed file hashes, and test uninstall/reinstall without removing unrelated files or app data.
- [x] Launch the installed executable and exercise a model download using the identical release executable in an isolated automated harness; confirm background processes remain windowless.
- [x] Record validation results and deliver the installer, portable ZIP and checksums.

The app's own data and downloaded models remain outside the installation directory and are retained on uninstall. No signing certificate is configured; do not claim the installer is signed. No release publishing or Git push is requested.

## Validation results

- NSH 0.7.2: `nsh check` and optimized Windows packaging passed.
- GUI-mode regression executable: PE subsystem 2; all 11 download/process tests passed.
- `Subra.exe` and Setup.exe: PE subsystem 2 (Windows GUI); the app is x64 and imports only Windows system DLLs.
- NSIS 3.13 ZIP matched the published SHA-256; installer compiled with `/WX` (warnings are errors).
- Installed into `%LOCALAPPDATA%/Programs/Subra`; all six payload files matched the packaged hashes. Start Menu shortcut points directly to Subra.exe, with no command-line launcher.
- Installed app launched with a PATH containing only Windows system directories. Its accessibility tree showed the actual library/settings UI. The desktop was locked, so manual clicking was stopped.
- Automated model test used a copy of the byte-identical release executable and an isolated APPDATA. Only the test bundle differed; it invoked the real `ui/store.ts` download function and native model downloader.
- Tiny resumed from 76643137 bytes to 77691713 bytes, receiving 1048576 bytes from the server. Final SHA-256: `be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21`.
- Read-only 10 ms polling of visible ConsoleWindowClass/Windows Terminal windows recorded zero newly visible console windows during normal startup and during the automated model download.
- Upgrade, uninstall and reinstall passed. Uninstall retained an unrelated sentinel file as well as the existing user settings and model files. Final installation is present and verified.
- Artifacts: `dist/windows/Subra-1.0.0-windows-x64-Setup.exe`, `dist/windows/Subra-1.0.0-windows-x64-portable.zip`, `dist/windows/SHA256SUMS.txt`. The installer is unsigned. CI configuration was updated but not run remotely.
