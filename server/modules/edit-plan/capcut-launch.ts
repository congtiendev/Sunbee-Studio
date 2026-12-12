import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { probeMedia } from "../../services/capcut/probe.js";
import { logger } from "../../services/logger.js";
import { dataDir } from "../../env.js";
import { capcutExportDir } from "../../services/capcut/video-sync.js";
import { DEFAULT_MP4_RESOLUTION, MP4_RESOLUTIONS, type Mp4Resolution } from "../../../shared/edit-plan.js";

/**
 * Opens the draft just written in CapCut — and, when asked, exports it to MP4 — in the background: CapCut stays behind
 * the window the person is using (unless CapCut is the window they're using). Windows only.
 *
 * CapCut has no command line and its window shows nothing to automation (no accessibility tree), so it is driven by
 * messages sent to its windows (clicks that need no mouse and no focus), leaning on what CapCut keeps stable:
 * - CapCut reads new drafts while its home page is showing, never while a project is open: an open project is closed
 *   (CapCut has saved it as it went) to go back home — CapCut is not quit and started again. That CapCut has seen the
 *   new draft is read from its own list of drafts (`root_meta_info.json`). Only when CapCut isn't running is it started.
 * - the draft is opened by a click on the first card of the project list (the newest draft: the list is ordered by when a
 *   draft last changed), at a fixed place from the window's top-left at any window size.
 * - the export: CapCut's Export button (fixed from the editor's top-right corner); its dialog is a window of its own
 *   titled "<Export>-<draft name>" (in CapCut's language), found by that title, with its Export button fixed from its bottom-right corner. If the
 *   click opens nothing, CapCut's export key (Ctrl+M) is pressed, which needs CapCut in front for a moment. Once the MP4
 *   is written in full the dialog is closed — the paid 9:16 copy CapCut starts making after is not made.
 * A CapCut window that comes to the front by itself (starting, opening a project) is sent behind at once and the focus
 * goes back to the window that had it.
 */

/** CapCut's launcher: `%LOCALAPPDATA%\\CapCut\\Apps\\CapCut.exe`. */
const capcutExe = () => join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), "CapCut", "Apps", "CapCut.exe");

/**
 * Where things are, measured on CapCut 9.9: the first project card from the home window's client top-left (the same at
 * 1440×960 and maximized), the editor's Export button from its client top-right, the export dialog's Export button from
 * the dialog's bottom-right.
 */
export const CAPCUT_PLACES = {
  cardX: 307,
  cardY: 783,
  minWidth: 900,
  editorExportFromRight: 152,
  editorExportY: 17,
  dialogExportFromRight: 132,
  dialogExportFromBottom: 28,
} as const;

const SCRIPT = `
Add-Type @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class SunbeeWin {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", EntryPoint="GetWindowThreadProcessId")] public static extern uint ThreadOf(IntPtr h, IntPtr none);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  public static List<IntPtr> All() { var l = new List<IntPtr>(); EnumWindows((h, p) => { l.Add(h); return true; }, IntPtr.Zero); return l; }
}
"@
$exe = '__EXE__'; $meta = '__META__'; $folder = '__FOLDER__'; $wantExport = __EXPORT__; $show = __SHOW__; $resolution = '__RES__'
function Get-CapcutPids { @(Get-Process CapCut -ErrorAction SilentlyContinue | ForEach-Object { $_.Id }) }
function Test-Capcut($h) { $procId = 0; [SunbeeWin]::GetWindowThreadProcessId($h, [ref]$procId) | Out-Null; (Get-CapcutPids) -contains [int]$procId }
function Get-CapcutWindows {
  $pids = Get-CapcutPids
  foreach ($h in [SunbeeWin]::All()) {
    $procId = 0; [SunbeeWin]::GetWindowThreadProcessId($h, [ref]$procId) | Out-Null
    if ($pids -notcontains [int]$procId -or -not [SunbeeWin]::IsWindowVisible($h)) { continue }
    $t = New-Object System.Text.StringBuilder 512; [SunbeeWin]::GetWindowText($h, $t, 512) | Out-Null
    $c = New-Object System.Text.StringBuilder 128; [SunbeeWin]::GetClassName($h, $c, 128) | Out-Null
    $r = New-Object SunbeeWin+RECT; [SunbeeWin]::GetWindowRect($h, [ref]$r) | Out-Null
    [pscustomobject]@{ Handle = $h; Title = $t.ToString(); Class = $c.ToString(); W = $r.R - $r.L; H = $r.B - $r.T; Iconic = [SunbeeWin]::IsIconic($h) }
  }
}
function Get-MainWindows { Get-CapcutWindows | Where-Object { $_.Title -eq 'CapCut' -and $_.Class -match 'QWindowIcon$' } }
# The export dialog is titled "<Export in CapCut's language>-<draft name>" ("Export-…", "Xuất-…").
function Test-ExportTitle($t) { $t -ne 'CapCut' -and $t.EndsWith('-' + $folder) }
function Get-ExportDialog { Get-CapcutWindows | Where-Object { (Test-ExportTitle $_.Title) -and -not $_.Iconic } | Select-Object -First 1 }
# The export done: its dialog turns into a "saved — share it" box (a window of its own that comes forward, and starts
# the paid 9:16 copy). For a while, whatever export box shows is closed and the focus goes back.
function Close-ExportDialogs {
  $u = (Get-Date).AddSeconds(15)
  while ((Get-Date) -lt $u) {
    foreach ($x in @(Get-CapcutWindows | Where-Object { Test-ExportTitle $_.Title })) { [SunbeeWin]::PostMessage($x.Handle, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null }
    $fg = [SunbeeWin]::GetForegroundWindow()
    if (-not $userOwns -and $prev -ne [IntPtr]::Zero -and $fg -ne $prev -and (Test-Capcut $fg)) { Set-Focus $prev }
    Start-Sleep -Milliseconds 400
  }
}
function Get-Client($h) { $c = New-Object SunbeeWin+RECT; [SunbeeWin]::GetClientRect($h, [ref]$c) | Out-Null; $c }
# The window the person is using, and whether that is CapCut (then nothing is sent behind). Opened to be watched
# ("show"): nothing is sent behind either, and the editor comes to the front.
$prev = [SunbeeWin]::GetForegroundWindow()
$userOwns = $show -or (Test-Capcut $prev)
function Set-Focus($h) {
  $fg = [SunbeeWin]::GetForegroundWindow()
  $me = [SunbeeWin]::GetCurrentThreadId(); $them = [SunbeeWin]::ThreadOf($fg, [IntPtr]::Zero)
  [SunbeeWin]::AttachThreadInput($me, $them, $true) | Out-Null
  [SunbeeWin]::SetForegroundWindow($h) | Out-Null; [SunbeeWin]::BringWindowToTop($h) | Out-Null
  [SunbeeWin]::AttachThreadInput($me, $them, $false) | Out-Null
}
function Hide-Behind($h) {
  if ($userOwns) { return }
  [SunbeeWin]::SetWindowPos($h, [IntPtr]1, 0, 0, 0, 0, 0x0013) | Out-Null
  $fg = [SunbeeWin]::GetForegroundWindow()
  if ($prev -ne [IntPtr]::Zero -and $fg -ne $prev -and (Test-Capcut $fg)) { Set-Focus $prev }
}
function Send-Click($h, $x, $y) {
  $lp = [IntPtr](([int]$y -shl 16) -bor ([int]$x -band 0xFFFF))
  [SunbeeWin]::SendMessage($h, 0x0006, [IntPtr]1, [IntPtr]::Zero) | Out-Null
  [SunbeeWin]::SendMessage($h, 0x0200, [IntPtr]::Zero, $lp) | Out-Null; Start-Sleep -Milliseconds 100
  [SunbeeWin]::SendMessage($h, 0x0201, [IntPtr]1, $lp) | Out-Null; Start-Sleep -Milliseconds 100
  [SunbeeWin]::SendMessage($h, 0x0202, [IntPtr]::Zero, $lp) | Out-Null
}
function Test-Seen { (Test-Path -LiteralPath $meta) -and ((Get-Content -LiteralPath $meta -Raw -Encoding UTF8 -ErrorAction SilentlyContinue) -match [regex]::Escape($folder)) }
function Wait-Seen($sec) { $u = (Get-Date).AddSeconds($sec); while ((Get-Date) -lt $u) { if (Test-Seen) { return $true }; Start-Sleep -Milliseconds 700 }; return $false }
function Start-Capcut {
  Start-Process -FilePath $exe
  $u = (Get-Date).AddSeconds(45); $w = $null
  while (-not $w -and (Get-Date) -lt $u) { Start-Sleep -Milliseconds 250; $w = Get-MainWindows | Select-Object -First 1 }
  if (-not $w) { return $false }
  Hide-Behind $w.Handle
  Start-Sleep -Seconds 5
  foreach ($x in @(Get-MainWindows)) { Hide-Behind $x.Handle }
  return $true
}

# 1. CapCut running and showing its home page, with the new draft in its list. A project open in CapCut is marked
#    with ".locked" in its folder: then the window showing is that project's, and closing it goes back home, where
#    CapCut looks at its drafts again.
$root = Split-Path -Parent $meta
function Test-ProjectOpen { @(Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName '.locked') }).Count -gt 0 }
if ((Get-CapcutPids).Count -eq 0 -and -not (Start-Capcut)) { Write-Output 'nowindow'; exit 0 }
if (Test-ProjectOpen) {
  foreach ($x in @(Get-MainWindows | Where-Object { -not $_.Iconic })) { [SunbeeWin]::PostMessage($x.Handle, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null }
  $u = (Get-Date).AddSeconds(20)
  while ((Test-ProjectOpen) -and (Get-CapcutPids).Count -gt 0 -and (Get-Date) -lt $u) { Start-Sleep -Milliseconds 500 }
  Start-Sleep -Seconds 2
  # (A ".locked" left by a crash: the close quit CapCut instead — it starts again on its home page.)
  if ((Get-CapcutPids).Count -eq 0 -and -not (Start-Capcut)) { Write-Output 'nowindow'; exit 0 }
  if (Test-ProjectOpen) { Write-Output 'stillopen'; exit 0 }
}
if (-not (Wait-Seen 25)) {
  # Its home page did not look at the drafts again (27/11/2026: right after another project was closed, 25 s and
  # nothing): CapCut, with no project open now, is closed and started again — starting, it reads every draft.
  foreach ($x in @(Get-MainWindows)) { [SunbeeWin]::PostMessage($x.Handle, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null }
  $u = (Get-Date).AddSeconds(25)
  while ((Get-CapcutPids).Count -gt 0 -and (Get-Date) -lt $u) { Start-Sleep -Milliseconds 500 }
  if ((Get-CapcutPids).Count -gt 0) { Write-Output 'notseen'; exit 0 }
  Start-Sleep -Seconds 2
  if (-not (Start-Capcut)) { Write-Output 'nowindow'; exit 0 }
  if (-not (Wait-Seen 40)) { Write-Output 'notseen'; exit 0 }
}
Start-Sleep -Seconds 2
$homeWin = Get-MainWindows | Where-Object { -not $_.Iconic } | Sort-Object { $_.W * $_.H } -Descending | Select-Object -First 1
if (-not $homeWin) {
  $homeWin = Get-MainWindows | Select-Object -First 1
  if (-not $homeWin) { Write-Output 'nowindow'; exit 0 }
  [SunbeeWin]::ShowWindow($homeWin.Handle, 4) | Out-Null
  Start-Sleep -Milliseconds 800
}
Hide-Behind $homeWin.Handle
$c = Get-Client $homeWin.Handle
if ($c.R -lt __MINW__ -or $c.B -lt (__CARDY__ + 70)) {
  [SunbeeWin]::SetWindowPos($homeWin.Handle, [IntPtr]::Zero, 0, 0, 1440, 960, 0x0014) | Out-Null
  Start-Sleep -Milliseconds 1200
}

# 2. The newest card: the editor opens in a window of its own.
$before = @(Get-MainWindows | ForEach-Object { $_.Handle })
Send-Click $homeWin.Handle __CARDX__ __CARDY__
$editor = $null; $u = (Get-Date).AddSeconds(45)
while (-not $editor -and (Get-Date) -lt $u) {
  Start-Sleep -Milliseconds 200
  $editor = Get-MainWindows | Where-Object { $before -notcontains $_.Handle -and -not $_.Iconic -and $_.W -ge 900 } | Select-Object -First 1
}
if (-not $editor) { Write-Output 'unchanged'; exit 0 }
Hide-Behind $editor.Handle
# The project that opened is the new draft (CapCut marks it), not another one that happened to be first. A long draft
# marks itself late (28/11/2026: V39, 3 minutes, past 15 s — "opened another project" though it was the right one).
$u = (Get-Date).AddSeconds(__OPENWAIT__)
while (-not (Test-Path -LiteralPath (Join-Path (Join-Path $root $folder) '.locked')) -and (Get-Date) -lt $u) { Start-Sleep -Milliseconds 500 }
if (-not (Test-Path -LiteralPath (Join-Path (Join-Path $root $folder) '.locked'))) { Write-Output 'wrongdraft'; exit 0 }
if (-not $wantExport) {
  if ($show) { [SunbeeWin]::ShowWindow($editor.Handle, 9) | Out-Null; Set-Focus $editor.Handle }
  Write-Output 'opened'; exit 0
}

# 3. The export: its dialog, its Export button, the file written in full, the dialog closed.
# The draft loads first (CapCut shows a small loading box meanwhile; Export does nothing until it's gone).
Start-Sleep -Seconds 3
$u = (Get-Date).AddSeconds(90)
while ((Get-Date) -lt $u -and @(Get-MainWindows | Where-Object { $_.W -lt 600 -and -not $_.Iconic }).Count -gt 0) { Start-Sleep -Milliseconds 500 }
Start-Sleep -Seconds 3
Hide-Behind $editor.Handle
# The quality: CapCut reads it from its settings each time its export dialog opens.
if ($resolution) {
  $key = 'HKCU:\\Software\\Bytedance\\CapCut\\Modules\\Export'
  if (-not (Test-Path $key)) { New-Item -Path $key -Force | Out-Null }
  Set-ItemProperty -Path $key -Name 'Resolution' -Value $resolution -ErrorAction SilentlyContinue
}
$dialog = $null
# A long draft keeps CapCut loading its media well after the editor shows (27/11/2026: a 3-minute draft gave up after
# 6 clicks in ~20 s, while a 16-second one opened its dialog at once): clicked again until __OPENWAIT__ s have passed.
$openUntil = (Get-Date).AddSeconds(__OPENWAIT__)
for ($try = 0; -not $dialog -and ($try -lt 6 -or (Get-Date) -lt $openUntil); $try++) {
  $c = Get-Client $editor.Handle
  Send-Click $editor.Handle ($c.R - __EDITORRIGHT__) __EDITORY__
  for ($i = 0; $i -lt 8 -and -not $dialog; $i++) { Start-Sleep -Milliseconds 400; $dialog = Get-ExportDialog }
}
if (-not $dialog) {
  Set-Focus $editor.Handle
  Start-Sleep -Milliseconds 500
  [SunbeeWin]::keybd_event(0x11, 0, 0, [UIntPtr]::Zero); [SunbeeWin]::keybd_event(0x4D, 0, 0, [UIntPtr]::Zero)
  [SunbeeWin]::keybd_event(0x4D, 0, 2, [UIntPtr]::Zero); [SunbeeWin]::keybd_event(0x11, 0, 2, [UIntPtr]::Zero)
  for ($i = 0; $i -lt 16 -and -not $dialog; $i++) { Start-Sleep -Milliseconds 400; $dialog = Get-ExportDialog }
  if (-not $userOwns -and $prev -ne [IntPtr]::Zero) { Set-Focus $prev }
}
if (-not $dialog) { Write-Output 'nodialog'; exit 0 }
Hide-Behind $dialog.Handle
Start-Sleep -Milliseconds 600
$file = Join-Path '__DIR__' ($folder + '.mp4')
$since = Get-Date
$d = Get-Client $dialog.Handle
Send-Click $dialog.Handle ($d.R - __DIALOGRIGHT__) ($d.B - __DIALOGBOTTOM__)
$deadline = (Get-Date).AddSeconds(__WAIT__)
# CapCut renders first (up to about the video's length) and the file shows when it is written.
$last = -1; $same = 0
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 2
  $f = Get-Item -LiteralPath $file -ErrorAction SilentlyContinue
  if ($f -and $f.LastWriteTime -ge $since.AddSeconds(-2) -and $f.Length -gt 0) {
    if ($f.Length -eq $last) { $same++ } else { $same = 0; $last = $f.Length }
    if ($same -ge 2) { Close-ExportDialogs; Write-Output 'done'; exit 0 }
  }
}
Close-ExportDialogs
Write-Output 'timeout'
`;

const quote = (s: string) => s.replace(/'/g, "''");

/** Runs a PowerShell script; resolves to its last line of output ("" when it failed). */
/**
 * Runs the script from a file (27/11/2026: passed on the command line, base64 UTF-16, it grew past Windows' 32k-character
 * limit — "spawn ENAMETOOLONG" — and the export never started). The file goes when the script ends.
 */
export async function runScript(script: string, timeoutMs: number): Promise<string> {
  const dir = join(dataDir(), "cache", "capcut-scripts");
  await mkdir(dir, { recursive: true });
  const file = join(dir, `open-${Date.now()}-${process.pid}.ps1`);
  // With a BOM: Windows PowerShell reads a file without one as the system code page, not UTF-8.
  await writeFile(file, "\ufeff" + script, "utf8");
  return new Promise((resolve) => {
    const child = spawn("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file], {
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    });
    let out = "";
    child.stdout.on("data", (d: Buffer) => (out += d.toString()));
    const timer = setTimeout(() => child.kill(), timeoutMs);
    const done = (word: string) => {
      clearTimeout(timer);
      void rm(file, { force: true }).catch(() => undefined);
      resolve(word);
    };
    child.on("close", () => done(out.trim().split(/\r?\n/).at(-1)?.trim() ?? ""));
    child.on("error", () => done(""));
  });
}

export interface CapcutOpenResult {
  /** The draft is open in CapCut's editor. */
  opened: boolean;
  note: string;
  /** The MP4 CapCut wrote (its export folder; Sunbee's video sync copies it into the project's videos). */
  mp4?: { file: string; durationMs?: number };
}

/**
 * Opens the draft just written (`folderPath`) in CapCut, in the background, and — with `exportMp4` — exports it to MP4
 * with CapCut's own export (its settings as last used: resolution, frame rate…), checking the file's length against
 * the draft's (`expectedMs`).
 */
export async function openDraftInCapcut(
  folderPath: string,
  folderName: string,
  options: {
    exportMp4?: boolean;
    expectedMs: number;
    resolution?: Mp4Resolution;
    /** Opened for the person to watch: CapCut's editor comes to the front instead of staying behind. */
    show?: boolean;
  },
): Promise<CapcutOpenResult> {
  if (process.platform !== "win32") return { opened: false, note: "" };
  const exe = capcutExe();
  if (!existsSync(exe)) return { opened: false, note: "Không tìm thấy CapCut trên máy." };
  const dir = capcutExportDir() ?? "";
  // Long videos take a while to export: about real time at worst, with room to spare.
  const waitSec = Math.round(Math.min(3600, Math.max(180, 90 + (options.expectedMs / 1000) * 1.5)));
  // How long the Export button is tried while a long draft is still loading: ~20 s, plus 0.5 s per second of video.
  const openWait = Math.round(Math.min(240, Math.max(20, 20 + (options.expectedMs / 1000) * 0.5)));
  const values: Record<string, string> = {
    __EXE__: quote(exe),
    __META__: quote(join(dirname(folderPath), "root_meta_info.json")),
    __FOLDER__: quote(folderName),
    __EXPORT__: options.exportMp4 ? "$true" : "$false",
    __SHOW__: options.show ? "$true" : "$false",
    // (No choice made: 1080p, never the quality CapCut last used — V37 came out 854×480 that way, 28/11/2026.)
    __RES__: options.resolution && MP4_RESOLUTIONS.includes(options.resolution) ? options.resolution : DEFAULT_MP4_RESOLUTION,
    __DIR__: quote(dir),
    __WAIT__: String(waitSec),
    __OPENWAIT__: String(openWait),
    __MINW__: String(CAPCUT_PLACES.minWidth),
    __CARDX__: String(CAPCUT_PLACES.cardX),
    __CARDY__: String(CAPCUT_PLACES.cardY),
    __EDITORRIGHT__: String(CAPCUT_PLACES.editorExportFromRight),
    __EDITORY__: String(CAPCUT_PLACES.editorExportY),
    __DIALOGRIGHT__: String(CAPCUT_PLACES.dialogExportFromRight),
    __DIALOGBOTTOM__: String(CAPCUT_PLACES.dialogExportFromBottom),
  };
  // A function, not a string: "$" in a value (PowerShell's $true, a path) stays as it is.
  const script = SCRIPT.replace(/__[A-Z]+__/g, (key) => values[key] ?? key);
  const word = await runScript(script, (waitSec + openWait + 200) * 1000);
  // What the CapCut script reached (27/11/2026: an MP4 asked for, the draft only opened — nothing said why).
  logger.info("capcut open", { folder: folderName, exportMp4: options.exportMp4 === true, result: word });
  const notOpened: Record<string, string> = {
    nowindow: "CapCut không mở được: mở CapCut rồi chọn bản nháp mới ở đầu danh sách.",
    notseen: "CapCut chưa thấy bản nháp mới: về trang chủ CapCut (hoặc mở lại CapCut) để thấy nó.",
    unchanged: "Bản nháp mới nằm đầu danh sách CapCut (chưa tự mở được).",
    stillopen: "CapCut chưa đóng được dự án đang mở (có thể đang hỏi gì đó): xem CapCut.",
    wrongdraft: "CapCut mở một dự án khác bản nháp mới: chọn bản nháp mới trong CapCut.",
  };
  if (word in notOpened) return { opened: false, note: notOpened[word]! };
  if (word === "opened") return { opened: true, note: "Đã mở bản nháp mới trong CapCut (chạy ngầm)." };
  if (word !== "done") {
    const why: Record<string, string> = {
      nodialog: "Đã mở bản nháp nhưng CapCut không mở hộp xuất — xuất tay trong CapCut (Ctrl+M).",
      timeout: "Đã bấm Xuất nhưng chưa thấy tệp MP4 trong thư mục xuất của CapCut — có thể CapCut đòi đăng nhập/Pro cho hiệu ứng trong bản nháp, thư mục xuất không phải mặc định, hoặc xuất quá lâu: xem CapCut.",
    };
    return { opened: true, note: why[word] ?? "Đã mở bản nháp nhưng chưa xuất được MP4." };
  }
  const file = join(dir, `${folderName}.mp4`);
  const durationMs = (await probeMedia(file).catch(() => null))?.durationMs;
  const off = durationMs !== undefined && Math.abs(durationMs - options.expectedMs) > 2000;
  return {
    opened: true,
    mp4: { file, ...(durationMs !== undefined ? { durationMs } : {}) },
    note: off
      ? `Đã xuất MP4 nhưng dài ${Math.round(durationMs / 1000)} giây, bản nháp dài ${Math.round(options.expectedMs / 1000)} giây — xem lại trong CapCut.`
      : `Đã xuất MP4 bằng CapCut: ${folderName}.mp4.`,
  };
}
