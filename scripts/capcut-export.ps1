# Exports a CapCut project to MP4 with CapCut itself, by driving its window like a person would
# (CapCut has no command line, no deeplink to a project, and its Qt UI exposes nothing to UI
# Automation). For testing builds: the CapCut project written by Sunbee stays the deliverable.
#
#   pwsh scripts/capcut-export.ps1 -Project <draft folder name> [-Calibrate]
#
# While it opens the project and starts the export (~30 s) it owns the mouse and keyboard — don't
# touch them. CapCut must be on its home screen. The window is put at a fixed place and size first,
# so the click points in capcut-export.points.json stay valid; -Calibrate only takes screenshots
# (to scratch/capcut-calibrate/) at each step, to find those points again after a CapCut update.
param(
  [Parameter(Mandatory = $true)][string]$Project,
  [switch]$Calibrate,
  [string]$Shots = "$env:TEMP\capcut-export-shots",
  [int]$TimeoutMinutes = 20
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type @"
using System; using System.Runtime.InteropServices;
public class CC {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int hh, bool repaint);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint f, IntPtr e);
}
"@
[CC]::SetProcessDPIAware() | Out-Null
New-Item -ItemType Directory -Force $Shots | Out-Null

# The window's fixed place: every click point is relative to it.
$WIN = @{ X = 0; Y = 0; W = 1600; H = 900 }
$points = Get-Content (Join-Path $PSScriptRoot "capcut-export.points.json") -Raw -ErrorAction SilentlyContinue | ConvertFrom-Json

function Shot([string]$name) {
  $bmp = New-Object System.Drawing.Bitmap $WIN.W, $WIN.H
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($WIN.X, $WIN.Y, 0, 0, (New-Object System.Drawing.Size $WIN.W, $WIN.H))
  $file = Join-Path $Shots "$((Get-Date).ToString('HHmmss'))-$name.png"
  $bmp.Save($file); $g.Dispose(); $bmp.Dispose()
  Write-Host "shot: $file"
}
function Click([string]$name) {
  $p = $points.$name
  if (-not $p) { throw "No click point '$name' yet — run with -Calibrate and set it in capcut-export.points.json." }
  [CC]::SetCursorPos($WIN.X + $p.x, $WIN.Y + $p.y) | Out-Null
  Start-Sleep -Milliseconds 150
  [CC]::mouse_event(0x02, 0, 0, 0, [IntPtr]::Zero); [CC]::mouse_event(0x04, 0, 0, 0, [IntPtr]::Zero)
  Start-Sleep -Milliseconds 400
}
function Keys([string]$keys) { [System.Windows.Forms.SendKeys]::SendWait($keys); Start-Sleep -Milliseconds 400 }
function MainWindow() {
  Get-Process CapCut -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
}

$draftsRoot = Join-Path $env:LOCALAPPDATA "CapCut\User Data\Projects\com.lveditor.draft"
if (-not (Test-Path (Join-Path $draftsRoot $Project))) { throw "No CapCut project '$Project' in $draftsRoot" }
$videos = Join-Path $env:LOCALAPPDATA "CapCut\Videos"
$target = Join-Path $videos "$Project.mp4"
if (Test-Path $target) { throw "$target already exists — CapCut would export under another name; move it first." }

$app = MainWindow
if (-not $app) { throw "CapCut isn't running — open it on its home screen first." }
# The project to export is the newest: CapCut lists the most recently changed first.
(Get-Item (Join-Path $draftsRoot $Project)).LastWriteTime = Get-Date
foreach ($f in @("draft_meta_info.json", "draft_info.json")) {
  $p = Join-Path $draftsRoot "$Project\$f"; if (Test-Path $p) { (Get-Item $p).LastWriteTime = Get-Date }
}

# 1. CapCut in front, at its fixed place.
[CC]::ShowWindow($app.MainWindowHandle, 9) | Out-Null
[CC]::MoveWindow($app.MainWindowHandle, $WIN.X, $WIN.Y, $WIN.W, $WIN.H, $true) | Out-Null
[CC]::SetForegroundWindow($app.MainWindowHandle) | Out-Null
Start-Sleep -Seconds 2
Shot "1-home"
if ($Calibrate) { Write-Host "calibrate: home screen captured. Stopping before any click."; exit 0 }

# 2. Open the first (newest) project.
Click "firstProject"; Start-Sleep -Seconds 8; Shot "2-editor"
# 3. Export dialog (Ctrl+E), then its Export button.
Keys "^e"; Start-Sleep -Seconds 2; Shot "3-export-dialog"
Click "exportButton"; Start-Sleep -Seconds 3; Shot "4-exporting"
Write-Host "export started — you can use the computer again."

# 4. Wait for the file to appear and stop growing.
$deadline = (Get-Date).AddMinutes($TimeoutMinutes); $last = -1; $still = 0
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 3
  if (-not (Test-Path $target)) { continue }
  $size = (Get-Item $target).Length
  if ($size -eq $last -and $size -gt 0) { $still++ } else { $still = 0 }
  $last = $size
  if ($still -ge 3) { break }
}
if ($still -lt 3) { Shot "timeout"; throw "Export didn't finish in $TimeoutMinutes min: $target" }
Shot "5-done"
Write-Host "video: $target ($([math]::Round($last / 1MB, 1)) MB)"
