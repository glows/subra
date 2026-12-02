[CmdletBinding()]
param(
    [switch]$SkipAppBuild,
    [string]$AppDirectory,
    [string]$NsisPath,
    [string]$OutputDirectory
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$metadata = Get-Content -LiteralPath (Join-Path $repoRoot 'nsh.json') -Raw | ConvertFrom-Json
$version = [string]$metadata.version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Installer requires a three-part numeric version in nsh.json.' }
if (!$OutputDirectory) { $OutputDirectory = Join-Path $repoRoot 'dist/windows' }
$OutputDirectory = [IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null

function Assert-GuiExecutable([string]$Path) {
    $bytes = [IO.File]::ReadAllBytes($Path)
    if ($bytes.Length -lt 256 -or $bytes[0] -ne 0x4d -or $bytes[1] -ne 0x5a) { throw "Not a PE executable: $Path" }
    $peOffset = [BitConverter]::ToInt32($bytes, 0x3c)
    if ($peOffset -lt 0 -or $peOffset + 94 -gt $bytes.Length -or [BitConverter]::ToUInt32($bytes, $peOffset) -ne 0x4550) {
        throw "Invalid PE header: $Path"
    }
    $subsystem = [BitConverter]::ToUInt16($bytes, $peOffset + 24 + 68)
    if ($subsystem -ne 2) { throw "Console executable rejected (subsystem $subsystem): $Path" }
    Write-Host "Verified Windows GUI subsystem: $Path"
}

if (!$SkipAppBuild) {
    $testExe = Join-Path $OutputDirectory 'windows-background-tests.exe'
    & rustc --edition 2024 --test (Join-Path $repoRoot 'tests/downloads.rs') -o $testExe
    if ($LASTEXITCODE -ne 0) { throw 'Could not compile Windows regression tests.' }
    Assert-GuiExecutable $testExe
    $testOut = Join-Path $OutputDirectory 'windows-background-tests.stdout.log'
    $testErr = Join-Path $OutputDirectory 'windows-background-tests.stderr.log'
    $testRun = Start-Process -FilePath $testExe -ArgumentList '--test-threads=1' -WindowStyle Hidden -Wait -PassThru -RedirectStandardOutput $testOut -RedirectStandardError $testErr
    Get-Content -LiteralPath $testOut
    Get-Content -LiteralPath $testErr
    if ($testRun.ExitCode -ne 0) { throw 'Windows background-process/download regression tests failed.' }
    Push-Location $repoRoot
    try {
        & nsh check
        if ($LASTEXITCODE -ne 0) { throw 'nsh check failed.' }
        $appOutput = Join-Path $OutputDirectory 'app'
        & nsh package --target windows --out $appOutput
        if ($LASTEXITCODE -ne 0) { throw 'Windows application packaging failed.' }
    } finally {
        Pop-Location
    }
    $executables = @(Get-ChildItem -LiteralPath $appOutput -Filter Subra.exe -File -Recurse)
    if ($executables.Count -ne 1) { throw 'Expected exactly one packaged Subra.exe.' }
    $AppDirectory = $executables[0].DirectoryName
}
if (!$AppDirectory) { throw 'Supply -AppDirectory when using -SkipAppBuild.' }
$AppDirectory = (Resolve-Path -LiteralPath $AppDirectory).Path
$appExe = Join-Path $AppDirectory 'Subra.exe'
Assert-GuiExecutable $appExe
$appBytes = [IO.File]::ReadAllBytes($appExe)
$peOffset = [BitConverter]::ToInt32($appBytes, 0x3c)
if ([BitConverter]::ToUInt16($appBytes, $peOffset + 4) -ne 0x8664) { throw 'Expected an x64 application.' }

if (!$NsisPath) {
    $compiler = Get-Command makensis.exe -ErrorAction SilentlyContinue
    if ($compiler) { $NsisPath = $compiler.Source }
}
if (!$NsisPath) {
    $candidates = @(
        "${env:ProgramFiles(x86)}/NSIS/makensis.exe",
        "$env:ProgramFiles/NSIS/makensis.exe"
    )
    $localTools = Join-Path $env:LOCALAPPDATA 'SubraDevTools/nsis'
    if (Test-Path -LiteralPath $localTools) {
        $candidates += Get-ChildItem -LiteralPath $localTools -Directory | Sort-Object Name -Descending | ForEach-Object { Join-Path $_.FullName 'makensis.exe' }
    }
    $NsisPath = $candidates | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
}
if (!$NsisPath) { throw 'NSIS compiler not found. Install NSIS or supply -NsisPath.' }

$files = @(Get-ChildItem -LiteralPath $AppDirectory -File -Recurse)
$manifest = [Collections.Generic.List[string]]::new()
foreach ($file in $files) {
    $relative = $file.FullName.Substring($AppDirectory.TrimEnd('\', '/').Length + 1).Replace('/', '\')
    if ($relative -match '[\$"\r\n]') { throw "Unsupported package filename: $relative" }
    $manifest.Add('Delete "$INSTDIR\' + $relative + '"')
}
foreach ($directory in (Get-ChildItem -LiteralPath $AppDirectory -Directory -Recurse | Sort-Object { $_.FullName.Length } -Descending)) {
    $relative = $directory.FullName.Substring($AppDirectory.TrimEnd('\', '/').Length + 1).Replace('/', '\')
    if ($relative -match '[\$"\r\n]') { throw "Unsupported package directory: $relative" }
    $manifest.Add('RMDir "$INSTDIR\' + $relative + '"')
}
$manifestPath = Join-Path $OutputDirectory 'uninstall-files.nsh'
[IO.File]::WriteAllLines($manifestPath, $manifest, [Text.UTF8Encoding]::new($false))
$estimatedSize = [int][Math]::Ceiling(($files | Measure-Object Length -Sum).Sum / 1024)
$installer = Join-Path $OutputDirectory "Subra-$version-windows-x64-Setup.exe"
$defines = @(
    "/DAPP_DIR=$AppDirectory",
    "/DOUTPUT_FILE=$installer",
    "/DAPP_VERSION=$version",
    "/DAPP_VERSION_QUAD=$version.0",
    "/DAPP_SIZE_KB=$estimatedSize",
    "/DUNINSTALL_MANIFEST=$manifestPath"
)
$icon = Join-Path $repoRoot '.nsh/windows/icon.ico'
if (Test-Path -LiteralPath $icon) { $defines += "/DAPP_ICON=$icon" }
& $NsisPath /WX @defines (Join-Path $repoRoot 'packaging/windows/subra.nsi')
if ($LASTEXITCODE -ne 0) { throw 'NSIS installer compilation failed.' }
Assert-GuiExecutable $installer

$portableZip = Join-Path $OutputDirectory "Subra-$version-windows-x64-portable.zip"
if (Test-Path -LiteralPath $portableZip) { Remove-Item -LiteralPath $portableZip }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($AppDirectory, $portableZip, [IO.Compression.CompressionLevel]::Optimal, $true)
$checksums = @($installer, $portableZip) | ForEach-Object {
    '{0}  {1}' -f (Get-FileHash -LiteralPath $_ -Algorithm SHA256).Hash.ToLower(), [IO.Path]::GetFileName($_)
}
$checksums | Set-Content -LiteralPath (Join-Path $OutputDirectory 'SHA256SUMS.txt') -Encoding ascii
Write-Host "Installer: $installer"
Write-Host "Portable:  $portableZip"
