import { runScript } from "../edit-plan/capcut-launch.js";
import { logger } from "../../services/logger.js";

/**
 * CapCut's "Đăng làm mẫu" opened on the project and its two fields typed in (5/12/2026, the user: "AI suggests, then it
 * types them itself"), stopping before CapCut's own "Đăng" — the person publishes. CapCut shows nothing to automation
 * and keeps no name/description in the project's files, so its windows are driven like `capcut-launch.ts` does, at
 * places measured on CapCut 9.8 (1920×1032 editor, 100% scale):
 * - the editor's "Đăng" button: 208 px from the client's right, 17 from its top (left of "Xuất");
 * - it opens a window of its own (the template's timeline, titled "Đăng làm mẫu" in CapCut's language), whose
 *   "Tiếp theo" is 34 px from the client's right and 12 from its bottom;
 * - that opens the form, a small window titled "CapCut" (420×466): the name field at (210, 155), the description at
 *   (210, 235), scaled with the form's width.
 * Typing goes in as Unicode character messages (no keyboard, no focus taken); the form then comes to the front.
 *
 * The timeline window starts with EVERY picture/video segment unlocked — each one a picture the template's user must
 * put in (5/12/2026: "2 ảnh" published as 50: the template's fixed clips, flashes and the cover frame) — and ignores
 * the project's `mutable_config`; the lock choice lives only in CapCut's memory. So before "Tiếp theo": Ctrl+A selects
 * every segment and one lock click locks them all, a click on the empty timeline drops the selection, then each slot's
 * own lock is clicked open again (its track's row, its start at the timeline's scale — measured from where the main
 * track's pixels end).
 */
export const PUBLISH_PLACES = {
  publishFromRight: 208,
  publishY: 17,
  nextFromRight: 34,
  nextFromBottom: 12,
  formWidth: 420,
  nameX: 210,
  nameY: 155,
  descriptionX: 210,
  descriptionY: 235,
  // The "Đăng làm mẫu" window's timeline (CapCut 9.9, 1920×1032): time 0 at x 20, the main track's row 50 px above
  // the client's bottom, each video track above it 34 px higher (in the draft's order), a segment's lock icon 16 px
  // right of its start.
  timeZeroX: 20,
  mainRowFromBottom: 50,
  rowStep: 34,
  lockFromStart: 16,
  // Scrolled to the top, the top track's row sits 707 px below the client's top.
  topRowY: 707,
  // The form's "Nâng cao" chevron; once opened and scrolled down, its switches 34 px from the form's right, the
  // "crop to fit" choice's dot at x 22, 48 px above the first switch.
  advancedX: 395,
  advancedY: 337,
  switchFromRight: 34,
  radioX: 22,
  radioAbove: 48,
} as const;

const SCRIPT = `
Add-Type @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class SunbeePub {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  public static List<IntPtr> All() { var l = new List<IntPtr>(); EnumWindows((h, p) => { l.Add(h); return true; }, IntPtr.Zero); return l; }
}
"@
$utf8 = [Text.Encoding]::UTF8
$name = $utf8.GetString([Convert]::FromBase64String('__NAME__'))
$desc = $utf8.GetString([Convert]::FromBase64String('__DESC__'))
# What stays open on the timeline: "<row>:<start in seconds>" — rows from the main track (0) up, the video tracks in
# the draft's order then the text tracks; the slots first. How many rows, and the main track's end in seconds.
$opens = @('__OPENS__'.Split(',') | Where-Object { $_ })
$rows = [int]'__ROWS__'
$mainEnd = [double]'__MAINEND__'
Add-Type -AssemblyName System.Drawing
function Get-CapcutPids { @(Get-Process CapCut -ErrorAction SilentlyContinue | ForEach-Object { $_.Id }) }
function Get-CapcutWindows {
  $pids = Get-CapcutPids
  foreach ($h in [SunbeePub]::All()) {
    $procId = 0; [SunbeePub]::GetWindowThreadProcessId($h, [ref]$procId) | Out-Null
    if ($pids -notcontains [int]$procId -or -not [SunbeePub]::IsWindowVisible($h) -or [SunbeePub]::IsIconic($h)) { continue }
    $t = New-Object System.Text.StringBuilder 512; [SunbeePub]::GetWindowText($h, $t, 512) | Out-Null
    $c = New-Object System.Text.StringBuilder 128; [SunbeePub]::GetClassName($h, $c, 128) | Out-Null
    $r = New-Object SunbeePub+RECT; [SunbeePub]::GetWindowRect($h, [ref]$r) | Out-Null
    if ($c.ToString() -notmatch 'QWindowIcon$') { continue }
    [pscustomobject]@{ Handle = $h; Title = $t.ToString(); W = $r.R - $r.L; H = $r.B - $r.T }
  }
}
function Get-Client($h) { $c = New-Object SunbeePub+RECT; [SunbeePub]::GetClientRect($h, [ref]$c) | Out-Null; $c }
function Get-Editor { Get-CapcutWindows | Where-Object { $_.Title -eq 'CapCut' -and $_.W -ge 900 } | Sort-Object { $_.W * $_.H } -Descending | Select-Object -First 1 }
# The template's timeline window: big, titled in CapCut's language (not "CapCut", not an export box "<Xuất>-<draft>").
function Get-PublishWindow { Get-CapcutWindows | Where-Object { $_.Title -ne 'CapCut' -and $_.W -ge 900 -and -not $_.Title.EndsWith('-' + '__FOLDER__') } | Select-Object -First 1 }
function Get-Form { Get-CapcutWindows | Where-Object { $_.Title -eq 'CapCut' -and $_.W -lt 700 -and $_.H -ge 300 } | Select-Object -First 1 }
function Set-Focus($h) {
  $fg = [SunbeePub]::GetForegroundWindow()
  $me = [SunbeePub]::GetCurrentThreadId(); $pid2 = 0; $them = [SunbeePub]::GetWindowThreadProcessId($fg, [ref]$pid2)
  [SunbeePub]::AttachThreadInput($me, $them, $true) | Out-Null
  [SunbeePub]::SetForegroundWindow($h) | Out-Null; [SunbeePub]::BringWindowToTop($h) | Out-Null
  [SunbeePub]::AttachThreadInput($me, $them, $false) | Out-Null
}
function Send-Click($h, $x, $y) {
  $lp = [IntPtr](([int]$y -shl 16) -bor ([int]$x -band 0xFFFF))
  [SunbeePub]::SendMessageW($h, 0x0006, [IntPtr]1, [IntPtr]::Zero) | Out-Null
  [SunbeePub]::SendMessageW($h, 0x0200, [IntPtr]::Zero, $lp) | Out-Null; Start-Sleep -Milliseconds 100
  [SunbeePub]::SendMessageW($h, 0x0201, [IntPtr]1, $lp) | Out-Null; Start-Sleep -Milliseconds 100
  [SunbeePub]::SendMessageW($h, 0x0202, [IntPtr]::Zero, $lp) | Out-Null
}
# A click with the mouse itself (CapCut in front for a moment), when a message click does nothing.
function Real-Click($h, $x, $y) {
  Set-Focus $h; Start-Sleep -Milliseconds 300
  $p = New-Object SunbeePub+POINT; $p.X = [int]$x; $p.Y = [int]$y; [SunbeePub]::ClientToScreen($h, [ref]$p) | Out-Null
  [SunbeePub]::SetCursorPos($p.X, $p.Y) | Out-Null; Start-Sleep -Milliseconds 150
  [SunbeePub]::mouse_event(0x02, 0, 0, 0, [UIntPtr]::Zero); [SunbeePub]::mouse_event(0x04, 0, 0, 0, [UIntPtr]::Zero)
}
function Wait-For($what, $sec) { $u = (Get-Date).AddSeconds($sec); while ((Get-Date) -lt $u) { $w = & $what; if ($w) { return $w }; Start-Sleep -Milliseconds 400 }; return $null }
# Clicks at a place until the window looked for shows: message clicks first, then the mouse.
function Click-Until($h, $x, $y, $what, $tries) {
  for ($i = 0; $i -lt $tries; $i++) {
    if ($i -lt [Math]::Max(1, $tries - 2)) { Send-Click $h $x $y } else { Real-Click $h $x $y }
    $w = Wait-For $what 6
    if ($w) { return $w }
  }
  return $null
}
function Type-Into($h, $x, $y, $text) {
  Send-Click $h $x $y; Start-Sleep -Milliseconds 300
  # Whatever the field held goes first (the end, then backspaces).
  [SunbeePub]::PostMessageW($h, 0x0100, [IntPtr]0x23, [IntPtr]0x014F0001) | Out-Null; [SunbeePub]::PostMessageW($h, 0x0101, [IntPtr]0x23, [IntPtr]0xC14F0001) | Out-Null
  for ($i = 0; $i -lt 200; $i++) { [SunbeePub]::PostMessageW($h, 0x0100, [IntPtr]0x08, [IntPtr]0x000E0001) | Out-Null; [SunbeePub]::PostMessageW($h, 0x0101, [IntPtr]0x08, [IntPtr]0xC00E0001) | Out-Null }
  Start-Sleep -Milliseconds 300
  foreach ($ch in $text.ToCharArray()) { [SunbeePub]::PostMessageW($h, 0x0102, [IntPtr][int]$ch, [IntPtr]1) | Out-Null }
  Start-Sleep -Milliseconds 500
}

# The window's client area as a picture (drawn even when behind others).
function Get-Shot($h) {
  $r = New-Object SunbeePub+RECT; [SunbeePub]::GetWindowRect($h, [ref]$r) | Out-Null
  $p = New-Object SunbeePub+POINT; [SunbeePub]::ClientToScreen($h, [ref]$p) | Out-Null
  $b = New-Object System.Drawing.Bitmap ($r.R - $r.L), ($r.B - $r.T)
  $g = [System.Drawing.Graphics]::FromImage($b); $dc = $g.GetHdc(); [SunbeePub]::PrintWindow($h, $dc, 2) | Out-Null; $g.ReleaseHdc($dc); $g.Dispose()
  [pscustomobject]@{ Bitmap = $b; DX = $p.X - $r.L; DY = $p.Y - $r.T }
}
function Press-SelectAll($h) {
  Set-Focus $h; Start-Sleep -Milliseconds 300
  [SunbeePub]::keybd_event(0x11, 0, 0, [UIntPtr]::Zero); [SunbeePub]::keybd_event(0x41, 0, 0, [UIntPtr]::Zero)
  [SunbeePub]::keybd_event(0x41, 0, 2, [UIntPtr]::Zero); [SunbeePub]::keybd_event(0x11, 0, 2, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 500
}
# (Called with "(-10)": a bare -10 reaches the function as the text "-10".)
function Wheel-At($h, $x, $y, [int]$notches) {
  Set-Focus $h; Start-Sleep -Milliseconds 200
  $p = New-Object SunbeePub+POINT; $p.X = [int]$x; $p.Y = [int]$y; [SunbeePub]::ClientToScreen($h, [ref]$p) | Out-Null
  [SunbeePub]::SetCursorPos($p.X, $p.Y) | Out-Null; Start-Sleep -Milliseconds 150
  $step = if ($notches -gt 0) { [uint32]120 } else { [uint32]([uint32]::MaxValue - 119) }
  for ($i = 0; $i -lt [Math]::Abs($notches); $i++) { [SunbeePub]::mouse_event(0x0800, 0, 0, $step, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60 }
  Start-Sleep -Milliseconds 500
}
# Every segment locked, then the slots and the words opened again. False = the timeline's scale could not be read.
function Lock-Fixed($pub) {
  if ($opens.Count -eq 0 -or $mainEnd -le 0) { return $true }
  $c = Get-Client $pub.Handle
  $mainY = $c.B - __MAINROW__
  # The tracks scrolled to the bottom, the main track in view (a window still loading ignores the wheel, and a fresh
  # one may show the top rows): scrolled until the main track's first pixels are not the empty timeline's.
  $shot = $null
  for ($try = 0; $try -lt 8; $try++) {
    Wheel-At $pub.Handle ($c.R - 200) ($mainY - __ROWSTEP__) (-10)
    $shot = Get-Shot $pub.Handle
    $y = $mainY + $shot.DY
    $bg = $shot.Bitmap.GetPixel([Math]::Min($shot.Bitmap.Width - 1, $c.R - 15 + $shot.DX), $y)
    $px = $shot.Bitmap.GetPixel(__ZEROX__ + 30 + $shot.DX, $y)
    if ([Math]::Abs($px.R - $bg.R) + [Math]::Abs($px.G - $bg.G) + [Math]::Abs($px.B - $bg.B) -gt 24) { break }
    $shot.Bitmap.Dispose(); $shot = $null; Start-Sleep -Seconds 1
  }
  if (-not $shot) { return $false }
  # The scale: where the main track's pixels end, against its end in seconds.
  $endX = -1
  for ($x = $c.R - 15; $x -gt __ZEROX__; $x--) {
    $px = $shot.Bitmap.GetPixel($x + $shot.DX, $y)
    if ([Math]::Abs($px.R - $bg.R) + [Math]::Abs($px.G - $bg.G) + [Math]::Abs($px.B - $bg.B) -gt 24) { $endX = $x; break }
  }
  $shot.Bitmap.Dispose()
  if ($endX -le __ZEROX__) { return $false }
  $pps = ($endX + 1 - __ZEROX__) / $mainEnd
  if ($pps -lt 3 -or $pps -gt 2000) { return $false }
  $places = foreach ($open in $opens) {
    $k, $t = $open.Split(':')
    [pscustomobject]@{ X = [int](__ZEROX__ + [double]$t * $pps + __LOCKX__); Y = [int]($mainY - [int]$k * __ROWSTEP__) }
  }
  $first = $places | Select-Object -First 1
  # All selected (the timeline focused first by a click on the first slot's body — a click on its empty part leaves
  # Ctrl+A unheard), one lock clicked: all locked.
  Real-Click $pub.Handle ($first.X + 40) $first.Y; Start-Sleep -Milliseconds 400
  Press-SelectAll $pub.Handle
  Real-Click $pub.Handle $first.X $first.Y; Start-Sleep -Milliseconds 800
  # The selection dropped (an empty place right of the edit), then each lock to keep open clicked: the rows in view
  # first, then — the tracks scrolled to the top, the top row at its place — the rows that were above the view.
  Real-Click $pub.Handle ($c.R - 30) ($mainY - __ROWSTEP__); Start-Sleep -Milliseconds 600
  $above = @()
  foreach ($p in $places) {
    if ($p.Y -lt __TOPROW__ - 17) { $above += $p; continue }
    Real-Click $pub.Handle $p.X $p.Y; Start-Sleep -Milliseconds 500
  }
  if ($above.Count -gt 0) {
    Wheel-At $pub.Handle ($c.R - 200) ($mainY - __ROWSTEP__) (10)
    Wheel-At $pub.Handle ($c.R - 200) ($mainY - __ROWSTEP__) (10)
    $shift = __TOPROW__ - ($mainY - ($rows - 1) * __ROWSTEP__)
    foreach ($p in $above) { Real-Click $pub.Handle $p.X ($p.Y + $shift); Start-Sleep -Milliseconds 500 }
  }
  return $true
}
# "Nâng cao" opened and set as Sunbee publishes (5/12/2026, the user: only pictures' size, words and the music may
# change): pictures cropped to fit the template, its sound may be replaced, the user's own video sound not kept, no
# flexible clip count. Its switches are found by colour down the form's right side (on = cyan, off = grey).
function Set-Advanced($form) {
  $f = Get-Client $form.Handle
  $s = if ($f.R -gt 0) { $f.R / __FORMW__ } else { 1 }
  Real-Click $form.Handle ([int](__ADVX__ * $s)) ([int](__ADVY__ * $s)); Start-Sleep -Milliseconds 1200
  $f = Get-Client $form.Handle
  Wheel-At $form.Handle ([int]($f.R / 2)) ([int]($f.B / 2)) (-10)
  $shot = Get-Shot $form.Handle
  $x = $f.R - [int](__SWITCHFROMRIGHT__ * $s)
  $bands = @(); $from = -1; $kind = ''
  for ($y = 0; $y -lt $f.B; $y++) {
    $px = $shot.Bitmap.GetPixel($x + $shot.DX, $y + $shot.DY)
    $k = if ($px.R -lt 60 -and $px.G -gt 150 -and $px.B -gt 150) { 'on' } elseif ([Math]::Abs($px.R - 79) -le 6 -and [Math]::Abs($px.B - 79) -le 6) { 'off' } else { '' }
    if ($k -ne $kind) {
      if ($kind -and ($y - $from) -ge 10 -and ($y - $from) -le 24) { $bands += [pscustomobject]@{ Y = [int](($from + $y) / 2); On = ($kind -eq 'on') } }
      $kind = $k; $from = $y
    }
  }
  $radioY = if ($bands.Count -gt 0) { $bands[0].Y - [int](__RADIOABOVE__ * $s) } else { -1 }
  $radioOn = $false
  if ($radioY -gt 0) { $px = $shot.Bitmap.GetPixel([int](__RADIOX__ * $s) + $shot.DX, $radioY + $shot.DY); $radioOn = ($px.R -lt 60 -and $px.G -gt 150) }
  $shot.Bitmap.Dispose()
  if ($bands.Count -lt 3) { return $false }
  if (-not $radioOn) { Real-Click $form.Handle ([int](__RADIOX__ * $s)) $radioY; Start-Sleep -Milliseconds 400 }
  $want = @($true, $false, $false)
  for ($i = 0; $i -lt 3; $i++) {
    if ($bands[$i].On -ne $want[$i]) { Real-Click $form.Handle $x $bands[$i].Y; Start-Sleep -Milliseconds 400 }
  }
  return $true
}

if ((Get-CapcutPids).Count -eq 0) { Write-Output 'noeditor'; exit 0 }
$form = Get-Form
if (-not $form) {
  $pub = Get-PublishWindow
  if (-not $pub) {
    $editor = Wait-For { Get-Editor } 20
    if (-not $editor) { Write-Output 'noeditor'; exit 0 }
    # A draft still loading ignores the button: tried for a while.
    $c = Get-Client $editor.Handle
    $pub = Click-Until $editor.Handle ($c.R - __PUBRIGHT__) __PUBY__ { Get-PublishWindow } 8
    if (-not $pub) { Write-Output 'nopublish'; exit 0 }
  }
  Start-Sleep -Seconds 2
  if (-not (Lock-Fixed $pub)) { Write-Output 'nolock'; exit 0 }
  $c = Get-Client $pub.Handle
  $form = Click-Until $pub.Handle ($c.R - __NEXTRIGHT__) ($c.B - __NEXTBOTTOM__) { Get-Form } 5
  if (-not $form) { Write-Output 'noform'; exit 0 }
  Start-Sleep -Seconds 1
}
$f = Get-Client $form.Handle
$s = if ($f.R -gt 0) { $f.R / __FORMW__ } else { 1 }
Type-Into $form.Handle ([int](__NAMEX__ * $s)) ([int](__NAMEY__ * $s)) $name
Type-Into $form.Handle ([int](__DESCX__ * $s)) ([int](__DESCY__ * $s)) $desc
if (-not (Set-Advanced $form)) { Write-Output 'noadvanced'; exit 0 }
Set-Focus $form.Handle
Write-Output 'filled'
`;

const b64 = (text: string) => Buffer.from(text, "utf8").toString("base64");

/** What the script reached, as the person reads it (null = the form is filled). */
const NOTES: Record<string, string> = {
  noeditor: "Dự án chưa mở trong CapCut.",
  nopublish:
    'CapCut không mở "Đăng làm mẫu" (bấm Đăng ở góc trên phải CapCut, rồi bấm lại ở đây).',
  noadvanced:
    'Đã điền tên và mô tả nhưng chưa đặt được mục "Nâng cao": mở Nâng cao, chọn "cắt xén cho vừa với mẫu", bật "Cho phép thay đổi âm thanh", tắt hai mục còn lại.',
  nolock:
    'Chưa khoá được các đoạn cố định trong "Đăng làm mẫu": bấm vào ổ khoá của từng đoạn không phải ô ảnh, rồi bấm Tiếp theo.',
  noform:
    'Đã mở "Đăng làm mẫu" nhưng chưa tới được ô tên (bấm "Tiếp theo" trong CapCut, rồi bấm lại ở đây).',
};

/**
 * Opens "Đăng làm mẫu" on the project open in CapCut (or uses the one showing) and types the name and description.
 * Returns null when filled, else what stopped it.
 */
export async function fillPublishForm(
  folderName: string,
  info: { name: string; description: string },
  /** What stays open on the publish window's timeline (rows from the main track up, slots first), how many rows, the main track's end. */
  places: {
    opens: { row: number; startSec: number }[];
    rows: number;
    mainEndSec: number;
  },
): Promise<string | null> {
  if (process.platform !== "win32") return "Chỉ chạy được trên Windows.";
  const values: Record<string, string> = {
    __NAME__: b64(info.name.trim()),
    __DESC__: b64(info.description.trim()),
    __FOLDER__: folderName.replace(/'/g, "''"),
    __PUBRIGHT__: String(PUBLISH_PLACES.publishFromRight),
    __PUBY__: String(PUBLISH_PLACES.publishY),
    __NEXTRIGHT__: String(PUBLISH_PLACES.nextFromRight),
    __NEXTBOTTOM__: String(PUBLISH_PLACES.nextFromBottom),
    __FORMW__: String(PUBLISH_PLACES.formWidth),
    __NAMEX__: String(PUBLISH_PLACES.nameX),
    __NAMEY__: String(PUBLISH_PLACES.nameY),
    __DESCX__: String(PUBLISH_PLACES.descriptionX),
    __DESCY__: String(PUBLISH_PLACES.descriptionY),
    __OPENS__: places.opens
      .map((o) => `${o.row}:${o.startSec.toFixed(3)}`)
      .join(","),
    __ROWS__: String(places.rows),
    __MAINEND__: places.mainEndSec.toFixed(3),
    __ZEROX__: String(PUBLISH_PLACES.timeZeroX),
    __MAINROW__: String(PUBLISH_PLACES.mainRowFromBottom),
    __ROWSTEP__: String(PUBLISH_PLACES.rowStep),
    __LOCKX__: String(PUBLISH_PLACES.lockFromStart),
    __TOPROW__: String(PUBLISH_PLACES.topRowY),
    __ADVX__: String(PUBLISH_PLACES.advancedX),
    __ADVY__: String(PUBLISH_PLACES.advancedY),
    __SWITCHFROMRIGHT__: String(PUBLISH_PLACES.switchFromRight),
    __RADIOX__: String(PUBLISH_PLACES.radioX),
    __RADIOABOVE__: String(PUBLISH_PLACES.radioAbove),
  };
  const script = SCRIPT.replace(/__[A-Z]+__/g, (key) => values[key] ?? key);
  const word = await runScript(script, 150_000);
  logger.info("capcut publish form", { folder: folderName, result: word });
  if (word === "filled") return null;
  return NOTES[word] ?? "Chưa điền được hộp Đăng làm mẫu của CapCut.";
}

const QUIT_SCRIPT = `
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class SunbeeQuit {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  public static List<IntPtr> All() { var l = new List<IntPtr>(); EnumWindows((h, p) => { l.Add(h); return true; }, IntPtr.Zero); return l; }
}
"@
function Get-CapcutPids { @(Get-Process CapCut -ErrorAction SilentlyContinue | ForEach-Object { $_.Id }) }
if ((Get-CapcutPids).Count -eq 0) { Write-Output 'closed'; exit 0 }
# Politely first: every visible CapCut window is closed (the form, "Đăng làm mẫu", the editor — which saves and goes
# home — then home, which quits), a few rounds.
$u = (Get-Date).AddSeconds(12)
while ((Get-CapcutPids).Count -gt 0 -and (Get-Date) -lt $u) {
  $pids = Get-CapcutPids
  foreach ($h in [SunbeeQuit]::All()) {
    $procId = 0; [SunbeeQuit]::GetWindowThreadProcessId($h, [ref]$procId) | Out-Null
    if ($pids -contains [int]$procId -and [SunbeeQuit]::IsWindowVisible($h)) { [SunbeeQuit]::PostMessageW($h, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null }
  }
  Start-Sleep -Milliseconds 1500
}
# Still there (a question box, a modal window): stopped.
if ((Get-CapcutPids).Count -gt 0) { Stop-Process -Name CapCut -Force -ErrorAction SilentlyContinue }
$u = (Get-Date).AddSeconds(15)
while ((Get-CapcutPids).Count -gt 0 -and (Get-Date) -lt $u) { Start-Sleep -Milliseconds 500 }
if ((Get-CapcutPids).Count -gt 0) { Write-Output 'stuck'; exit 0 }
Start-Sleep -Seconds 2
Write-Output 'closed'
`;

/**
 * CapCut closed whole, whatever it shows (5/12/2026, the user: "CapCut open → close it and open it again"): a
 * "Đăng làm mẫu" window or form left from before blocks opening the project, so publishing starts from a fresh CapCut.
 * Its windows are closed first (the editor saves on close), then whatever is left is stopped. False = still running.
 */
export async function quitCapcut(): Promise<boolean> {
  if (process.platform !== "win32") return true;
  const word = await runScript(QUIT_SCRIPT, 60_000);
  logger.info("capcut quit", { result: word });
  return word === "closed";
}
