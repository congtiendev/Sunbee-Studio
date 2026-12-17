# Gathers what changed in Sunbee's data since an earlier package (pack-for-new-machine.ps1), into one folder with a
# guide to move it into place. Code is not taken: it travels by git. Only reads the project.
#
#   pwsh scripts/pack-update-for-new-machine.ps1 -Since "2026-12-16 14:05" [-Out E:\sunbee-cap-nhat]
#
# Taken: the database (a fresh copy), files changed in data/ that git does not hold (files, sounds, videos, caches),
# Claude's notes and capcut-mcp. Of each video only its newest export. Not taken: data/scratch, models, virtualenvs.
param([Parameter(Mandatory)][datetime]$Since, [string]$Out = "E:\sunbee-cap-nhat")
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot
if ((Test-Path $Out) -and (Get-ChildItem $Out -Force | Select-Object -First 1)) { throw "$Out is not empty: give another -Out." }

# Paths inside the project, with forward slashes (as in pack-for-new-machine.ps1, plus all of data/scratch).
$skip = @(
  '^(release|dist|dist-server|dist-electron)$'
  '(^|/)(node_modules|__pycache__)$'
  '^data/(python|voice-engine-venv|voice-engine-cache|models|tools|threads-profile|prod|logs|scratch)$'
  '^data/code-video/(whisperx-venv|home)$'
  '^data/cache/(pip|npm|electron-builder)$'
  '^data/sunbee\.(db|before-).*'
) -join '|'

Push-Location $root
$tracked = [System.Collections.Generic.HashSet[string]]::new([string[]]@(git -c core.quotepath=false ls-files))
$inGit = @{}
git -c core.quotepath=false status --porcelain --untracked-files=all | ForEach-Object { $inGit[$_.Substring(3).Trim('"')] = $_.Substring(0, 2) }
Pop-Location
$codeNotCommitted = @($inGit.Keys | Where-Object { $_ -notmatch '^sunbee\.db' })

# Of each video only its newest export.
$superseded = @{}
Get-ChildItem (Join-Path $root "data\videos") -File -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -match '^V(\d+)_canh[\d-]+_(.+?)(_code)?\.(mp4|srt)$' } |
  Group-Object { $_.Name -replace '^V\d+_canh[\d-]+_(.+?)(_code)?\.(mp4|srt)$', '$1.$3' } |
  ForEach-Object {
    $_.Group | Sort-Object { [int]($_.Name -replace '^V(\d+)_.*', '$1') } -Descending | Select-Object -Skip 1 |
      ForEach-Object { $superseded["data/videos/$($_.Name)"] = $true }
  }

$found = [System.Collections.Generic.List[object]]::new()
function Find-Changed([string]$folder, [string]$inside) {
  $options = [System.IO.EnumerationOptions]::new()
  $options.AttributesToSkip = [System.IO.FileAttributes]::ReparsePoint
  foreach ($item in [System.IO.DirectoryInfo]::new($folder).EnumerateFileSystemInfos("*", $options)) {
    $relative = if ($inside) { "$inside/$($item.Name)" } else { $item.Name }
    if ($relative -match $skip -or $relative -eq ".git") { continue }
    if ($item -is [System.IO.DirectoryInfo]) { Find-Changed $item.FullName $relative; continue }
    if ($item.LastWriteTime -lt $Since -or $tracked.Contains($relative) -or $inGit.ContainsKey($relative) -or $superseded[$relative]) { continue }
    $found.Add([pscustomobject]@{ Path = $relative; From = $item.FullName; Length = $item.Length })
  }
}
Find-Changed $root ""

$app = Join-Path $Out "Sunbee-Studio"
New-Item -ItemType Directory -Force (Join-Path $app "data") | Out-Null
$failed = @()
function Copy-Kept([string]$from, [string]$to) {
  New-Item -ItemType Directory -Force (Split-Path $to) | Out-Null
  try { [System.IO.File]::Copy($from, $to, $true) } catch { $script:failed += $from }
}
foreach ($file in $found) { Copy-Kept $file.From (Join-Path $app $file.Path) }

# The database: a backup is consistent even while Sunbee runs.
$dbTime = Get-Date
Push-Location $root
node -e "const D=require('better-sqlite3');const d=new D('data/sunbee.db',{readonly:true});d.backup(process.argv[1]).then(()=>d.close())" (Join-Path $app "data\sunbee.db")
Pop-Location
if (-not (Test-Path (Join-Path $app "data\sunbee.db"))) { throw "could not back up the database" }

# Outside the project.
$notes = Join-Path $env:USERPROFILE ".claude\projects\$($root -replace '[:\\/]', '-')\memory"
$noteFiles = @(Get-ChildItem $notes -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -ge $Since })
foreach ($note in $noteFiles) { Copy-Kept $note.FullName (Join-Path $Out "claude-memory\$($note.Name)") }
$tool = Join-Path (Split-Path $root) "capcut-mcp"
$toolFiles = @(Get-ChildItem $tool -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch '\\node_modules\\' -and $_.LastWriteTime -ge $Since })
foreach ($file in $toolFiles) { Copy-Kept $file.FullName (Join-Path $Out ("capcut-mcp\" + $file.FullName.Substring($tool.Length + 1))) }

# The guide.
$mb = { param($filter) [math]::Round((($found | Where-Object { $_.Path -like $filter } | Measure-Object Length -Sum).Sum) / 1MB) }
$count = { param($filter) @($found | Where-Object { $_.Path -like $filter }).Count }
$dbMb = [math]::Round((Get-Item (Join-Path $app "data\sunbee.db")).Length / 1MB)
$guide = @'
# Cập nhật dữ liệu Sunbee sang máy mới

Thư mục này chỉ chứa **phần thay đổi từ {{SINCE}}** (sau bản `sunbee-9gb.zip`). **Code không nằm ở đây**: lấy bằng git.
Làm theo thứ tự, trên **máy mới**, đóng Sunbee trước (dev, prod, app).

Gọi đường dẫn thư mục này là `$pack` (ví dụ `D:\sunbee-cap-nhat`):

```powershell
$pack = "D:\sunbee-cap-nhat"
cd D:\Projects\Sunbee-Studio
```

## Trong thư mục này có gì

| Thư mục | Nội dung | Chép vào |
| --- | --- | --- |
| `Sunbee-Studio\data\sunbee.db` | database mới nhất ({{DBMB}} MB, sao lưu lúc {{DBTIME}}) | `D:\Projects\Sunbee-Studio\data\` (**thay hẳn** file cũ) |
| `Sunbee-Studio\data\files` | {{FILES}} file tải lên mới ({{FILESMB}} MB) | `...\data\files\` |
| `Sunbee-Studio\data\system-sounds` | {{SOUNDS}} file thư viện âm thanh mới hoặc đổi ({{SOUNDSMB}} MB) | `...\data\system-sounds\` |
| `Sunbee-Studio\data\videos` | {{VIDEOS}} file video xuất mới ({{VIDEOSMB}} MB, chỉ bản mới nhất của mỗi video) | `...\data\videos\` |
| `Sunbee-Studio\data\cache` | {{CACHE}} file cache dựng phim ({{CACHEMB}} MB) | `...\data\cache\` |
| `claude-memory` | {{NOTES}} ghi chú Claude mới hoặc đổi | `%USERPROFILE%\.claude\projects\d--Projects-Sunbee-Studio\memory\` |

## 1. Lấy code mới bằng git

```powershell
git fetch origin
git reset --hard origin/feature/video-studio-modules
```

Dùng `reset --hard` chỉ khi trên máy mới bạn chưa sửa code gì. Đã sửa rồi thì dùng `git pull`.

## 2. Chép dữ liệu vào đúng chỗ

```powershell
Remove-Item data\sunbee.db-wal, data\sunbee.db-shm -ErrorAction SilentlyContinue
robocopy "$pack\Sunbee-Studio" "D:\Projects\Sunbee-Studio" /E
robocopy "$pack\claude-memory" "$env:USERPROFILE\.claude\projects\d--Projects-Sunbee-Studio\memory" /E
```

Robocopy trả mã từ 0 đến 7 là thành công.

> **Cảnh báo:** `sunbee.db` thay hẳn database cũ. Nếu trên máy mới bạn đã tạo video hay sửa gì trong Sunbee từ lúc giải nén,
> phần đó sẽ mất (không gộp được). Chưa dùng gì thì cứ chép.

## 3. Model cài thêm từ hôm qua (tải mới, không chép)

Hai model dùng cho bước nghe lại giọng đọc và gắn nhãn thư viện âm thanh:

```powershell
data\python\Scripts\python.exe -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8', download_root='data/models/whisper')"

New-Item -ItemType Directory -Force data\models\panns | Out-Null
Invoke-WebRequest "https://zenodo.org/records/3987831/files/Cnn14_mAP%3D0.431.pth?download=1" -OutFile "data\models\panns\Cnn14_mAP=0.431.pth"
Invoke-WebRequest "https://raw.githubusercontent.com/qiuqiangkong/audioset_tagging_cnn/master/metadata/class_labels_indices.csv" -OutFile data\models\panns\class_labels_indices.csv
```

Gói npm và Python: `package.json`, `package-lock.json` và `requirements.txt` **không đổi** từ hôm qua, không cần cài thêm.
Sau này nếu `git diff` báo hai file npm đổi thì chạy `npm ci`.

## 4. Chạy lại

```powershell
npm run prod:deploy
npm run prod
```

## Không có trong thư mục này

- **Code chưa commit trên máy cũ: {{UNCOMMITTED}} file.** Chúng không có trên GitHub. Muốn có ở máy mới thì commit và push từ máy cũ trước bước 1.
- `data\scratch` (file thử, bản sao lưu tạm), các bản xuất cũ của cùng một video, model và môi trường Python (đã có trong hướng dẫn cài).
{{FAILED}}
'@
$failedNote = if ($failed.Count) { "- **Không chép được** (đang bị khoá, chạy lại sau): " + ($failed -join ", ") } else { "" }
$values = @{
  SINCE = $Since.ToString("dd/MM/yyyy HH:mm"); DBMB = $dbMb; DBTIME = $dbTime.ToString("dd/MM HH:mm")
  FILES = (& $count "data/files/*"); FILESMB = (& $mb "data/files/*")
  SOUNDS = (& $count "data/system-sounds/*"); SOUNDSMB = (& $mb "data/system-sounds/*")
  VIDEOS = (& $count "data/videos/*"); VIDEOSMB = (& $mb "data/videos/*")
  CACHE = (& $count "data/cache/*"); CACHEMB = (& $mb "data/cache/*")
  NOTES = $noteFiles.Count; UNCOMMITTED = $codeNotCommitted.Count; FAILED = $failedNote
}
foreach ($key in $values.Keys) { $guide = $guide.Replace("{{$key}}", [string]$values[$key]) }
Set-Content -Path (Join-Path $Out "HUONG-DAN.md") -Value $guide -Encoding utf8

$all = Get-ChildItem $Out -Recurse -File
"{0} files, {1:N2} GB -> {2}" -f $all.Count, (($all | Measure-Object Length -Sum).Sum / 1GB), $Out
"not copied (locked): $($failed.Count); code not committed: $($codeNotCommitted.Count)"
