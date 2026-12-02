[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$OutputPath,
    [Parameter(Mandatory)][string]$ReadyFile,
    [Parameter(Mandatory)][string]$StopFile,
    [int]$DurationSeconds = 180
)

$ErrorActionPreference = 'Stop'
# Read-only test instrumentation: record newly visible console/Terminal windows.
# No keyboard, mouse, window activation or other UI control is performed here.
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class SubraConsoleWatch {
    private delegate bool EnumWindowProc(IntPtr hwnd, IntPtr data);
    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowProc callback, IntPtr data);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr hwnd, StringBuilder name, int size);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);

    public sealed class WindowEvent {
        public long Handle { get; set; }
        public string WindowClass { get; set; }
        public uint ProcessId { get; set; }
        public string ProcessName { get; set; }
        public string SeenAtUtc { get; set; }
    }

    private static List<WindowEvent> VisibleConsoles() {
        var result = new List<WindowEvent>();
        EnumWindows((hwnd, data) => {
            if (!IsWindowVisible(hwnd)) return true;
            var name = new StringBuilder(256);
            GetClassName(hwnd, name, name.Capacity);
            string windowClass = name.ToString();
            if (windowClass != "ConsoleWindowClass" && windowClass != "CASCADIA_HOSTING_WINDOW_CLASS") return true;
            uint pid;
            GetWindowThreadProcessId(hwnd, out pid);
            string processName = "exited";
            try { using (var process = Process.GetProcessById((int)pid)) processName = process.ProcessName; } catch (ArgumentException) { }
            result.Add(new WindowEvent { Handle = hwnd.ToInt64(), WindowClass = windowClass, ProcessId = pid, ProcessName = processName, SeenAtUtc = DateTime.UtcNow.ToString("O") });
            return true;
        }, IntPtr.Zero);
        return result;
    }

    public static List<WindowEvent> Observe(int durationMs, string readyFile, string stopFile) {
        var seen = new HashSet<long>();
        foreach (var window in VisibleConsoles()) seen.Add(window.Handle);
        var events = new List<WindowEvent>();
        File.WriteAllText(readyFile, DateTime.UtcNow.ToString("O"));
        var clock = Stopwatch.StartNew();
        while (clock.ElapsedMilliseconds < durationMs && !File.Exists(stopFile)) {
            foreach (var window in VisibleConsoles()) if (seen.Add(window.Handle)) events.Add(window);
            Thread.Sleep(10);
        }
        return events;
    }
}
'@
$events = @([SubraConsoleWatch]::Observe($DurationSeconds * 1000, $ReadyFile, $StopFile))
[pscustomobject]@{
    pollingIntervalMs = 10
    newVisibleConsoleWindows = $events
    count = $events.Count
} | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $OutputPath -Encoding utf8
if ($events.Count -gt 0) { exit 1 }
