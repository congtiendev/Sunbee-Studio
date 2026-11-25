import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { capcutRunning } from "./draft-versions.js";

/**
 * Closes CapCut and opens it again so the draft just written shows at the top of its list (CapCut only reads its
 * draft folder when it starts), then opens that draft. Windows only. The close is the polite one (a window-close
 * request, never a forced kill): CapCut saves its drafts as it goes, and a forced kill could cost the last edit. If it
 * doesn't close in time it is left alone and the note says so.
 *
 * CapCut has no way to be told which draft to open, and its window shows nothing to automation (no accessibility
 * tree), so the draft is opened the way a person would: a click on the first card of the project list. That is the right
 * card because the list is ordered by the time a draft was last changed and the one just written is the newest. The click
 * is only made when the window has the size the card position was measured at, and it is checked afterwards (the screen
 * must change); when either fails the draft is left at the top of the list and the note says so.
 */
const CLOSE_WAIT_MS = 25_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** CapCut's launcher: `%LOCALAPPDATA%\\CapCut\\Apps\\CapCut.exe`. */
const capcutExe = () => join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), "CapCut", "Apps", "CapCut.exe");

/** The home window as measured: its size, and the centre of the first project card in it. */
export const HOME_WINDOW = { width: 1440, height: 960, cardX: 307, cardY: 784, tolerance: 8 } as const;

/**
 * Waits for CapCut's home window, clicks the first project card and checks the screen changed. Prints one word:
 * `opened`, `unchanged` (clicked, screen the same), `size` (window isn't the measured size) or `nowindow`.
 */
const OPEN_FIRST_DRAFT_SCRIPT = `
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class SunbeeWin {
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr e);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
}
"@
function Find-Window {
  Get-Process CapCut -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -eq 'CapCut' } | Select-Object -First 1
}
function Shot($r) {
  $w = $r.R - $r.L; $h = $r.B - $r.T
  $bmp = New-Object System.Drawing.Bitmap $w, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($r.L, $r.T, 0, 0, (New-Object System.Drawing.Size $w, $h))
  $g.Dispose()
  $small = New-Object System.Drawing.Bitmap $bmp, 48, 32
  $bmp.Dispose()
  return $small
}
function Distance($a, $b) {
  $sum = 0
  for ($x = 0; $x -lt 48; $x++) { for ($y = 0; $y -lt 32; $y++) {
    $p = $a.GetPixel($x, $y); $q = $b.GetPixel($x, $y)
    $sum += [Math]::Abs($p.R - $q.R) + [Math]::Abs($p.G - $q.G) + [Math]::Abs($p.B - $q.B)
  } }
  return $sum / (48 * 32 * 3)
}
$until = (Get-Date).AddSeconds(45)
$p = $null
while ((Get-Date) -lt $until -and -not $p) { $p = Find-Window; if (-not $p) { Start-Sleep -Milliseconds 500 } }
if (-not $p) { Write-Output 'nowindow'; exit 0 }
Start-Sleep -Seconds 6
$p = Find-Window
if (-not $p) { Write-Output 'nowindow'; exit 0 }
$r = New-Object SunbeeWin+RECT
[SunbeeWin]::GetWindowRect($p.MainWindowHandle, [ref]$r) | Out-Null
$w = $r.R - $r.L; $h = $r.B - $r.T
if ([Math]::Abs($w - __W__) -gt __TOL__ -or [Math]::Abs($h - __H__) -gt __TOL__) { Write-Output 'size'; exit 0 }
[SunbeeWin]::SetForegroundWindow($p.MainWindowHandle) | Out-Null
Start-Sleep -Milliseconds 500
$before = Shot $r
[SunbeeWin]::SetCursorPos($r.L + __X__, $r.T + __Y__) | Out-Null
Start-Sleep -Milliseconds 200
[SunbeeWin]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)
[SunbeeWin]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Seconds 5
$p = Find-Window
$r2 = New-Object SunbeeWin+RECT
if ($p) { [SunbeeWin]::GetWindowRect($p.MainWindowHandle, [ref]$r2) | Out-Null } else { $r2 = $r }
$after = Shot $r2
if ((Distance $before $after) -gt 12) { Write-Output 'opened' } else { Write-Output 'unchanged' }
`
  .replaceAll("__W__", String(HOME_WINDOW.width))
  .replaceAll("__H__", String(HOME_WINDOW.height))
  .replaceAll("__TOL__", String(HOME_WINDOW.tolerance))
  .replaceAll("__X__", String(HOME_WINDOW.cardX))
  .replaceAll("__Y__", String(HOME_WINDOW.cardY));

/** Clicks the first project card of CapCut's home window. Resolves to what happened (see the script's words). */
function openFirstDraft(): Promise<string> {
  return new Promise((resolve) => {
    const encoded = Buffer.from(OPEN_FIRST_DRAFT_SCRIPT, "utf16le").toString("base64");
    const child = spawn("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded], {
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    });
    let out = "";
    child.stdout.on("data", (d: Buffer) => (out += d.toString()));
    const timer = setTimeout(() => child.kill(), 90_000);
    child.on("close", () => {
      clearTimeout(timer);
      resolve(out.trim().split(/\s+/).at(-1) ?? "");
    });
    child.on("error", () => {
      clearTimeout(timer);
      resolve("");
    });
  });
}

export async function restartCapcut(): Promise<{ restarted: boolean; note: string }> {
  if (process.platform !== "win32") return { restarted: false, note: "" };
  const exe = capcutExe();
  if (!existsSync(exe)) return { restarted: false, note: "Không tìm thấy CapCut trên máy để mở lại." };
  const wasRunning = capcutRunning();
  if (wasRunning) {
    // No /F: a window-close request, so CapCut closes itself the way a person closing it would. (Its helper processes
    // answer that they can only be ended forcefully; they go away with the main window.)
    spawnSync("taskkill", ["/IM", "CapCut.exe"], { encoding: "utf8" });
    const until = Date.now() + CLOSE_WAIT_MS;
    while (capcutRunning() && Date.now() < until) await sleep(500);
    if (capcutRunning()) {
      return { restarted: false, note: "CapCut chưa đóng được (có thể đang hỏi lưu): đóng CapCut rồi mở lại để thấy bản nháp mới." };
    }
    // The last of its processes need a moment to let go of the draft folder.
    await sleep(1500);
  }
  spawn(exe, [], { detached: true, stdio: "ignore" }).unref();
  const opened = await openFirstDraft();
  const head = wasRunning ? "Đã đóng và mở lại CapCut" : "Đã mở CapCut";
  if (opened === "opened") return { restarted: true, note: `${head} và mở bản nháp mới.` };
  return {
    restarted: true,
    note: `${head} — bản nháp mới nằm đầu danh sách${opened === "size" ? " (cửa sổ CapCut không ở cỡ mặc định nên chưa tự mở được)" : ""}.`,
  };
}
