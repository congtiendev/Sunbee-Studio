# Zips everything of Sunbee a new machine can't install by itself (code, database, files, videos, caches that cost AI),
# leaving out packages, virtualenvs, models and throwaway data. Only reads the project. See docs/chuyen-may.md.
#
#   pwsh scripts/pack-for-new-machine.ps1 [-Out E:\sunbee-9gb.zip] [-AllExports]
#
# Of each video in data/videos only its newest export (V<n>_...) goes in, unless -AllExports.
param([string]$Out = "E:\sunbee-9gb.zip", [switch]$AllExports)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot
if (Test-Path $Out) { throw "$Out already exists: delete it or give another -Out." }

# Paths inside the project, with forward slashes.
$skip = @(
  '^(release|dist|dist-server|dist-electron)$'
  '(^|/)(node_modules|__pycache__)$'
  '^data/(python|voice-engine-venv|voice-engine-cache|models|tools|threads-profile|prod|logs)$'
  '^data/code-video/(whisperx-venv|home)$'
  '^data/cache/(pip|npm|electron-builder)$'
  '^data/scratch/(regress-data|code-trial/parts|pack-db)$'
  '^data/scratch/code-trial/[^/]*\.mp4$'
  '^data/sunbee\.(db|before-).*'
) -join '|'
# Older exports of a video that a newer one replaces.
$superseded = @{}
if (-not $AllExports) {
  Get-ChildItem (Join-Path $root "data\videos") -File -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '^V(\d+)_canh[\d-]+_(.+?)(_code)?\.(mp4|srt)$' } |
    Group-Object { $_.Name -replace '^V\d+_canh[\d-]+_(.+?)(_code)?\.(mp4|srt)$', '$1.$3' } |
    ForEach-Object {
      $_.Group | Sort-Object { [int]($_.Name -replace '^V(\d+)_.*', '$1') } -Descending | Select-Object -Skip 1 |
        ForEach-Object { $superseded["data/videos/$($_.Name)"] = $true }
    }
}
# Already compressed: stored as they are, which is much faster.
$stored = '.mp4', '.mov', '.webm', '.mp3', '.m4a', '.aac', '.ogg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.zip'

$work = Join-Path $root "data\scratch\pack-db"
New-Item -ItemType Directory -Force $work | Out-Null
$dbCopy = Join-Path $work "sunbee.db"
Push-Location $root
node -e "const D=require('better-sqlite3');const d=new D('data/sunbee.db',{readonly:true});d.backup(process.argv[1]).then(()=>d.close())" $dbCopy
Pop-Location
if (-not (Test-Path $dbCopy)) { throw "could not back up the database" }

$zip = [System.IO.Compression.ZipFile]::Open($Out, "Create")
$count = 0
function Add-File([string]$path, [string]$name) {
  $level = if ($stored -contains [System.IO.Path]::GetExtension($path).ToLower()) { "NoCompression" } else { "Fastest" }
  $entry = $zip.CreateEntry($name, [System.IO.Compression.CompressionLevel]$level)
  $from = [System.IO.File]::Open($path, "Open", "Read", "ReadWrite, Delete")
  try {
    $entry.LastWriteTime = [System.IO.File]::GetLastWriteTime($path)
    $to = $entry.Open()
    try { $from.CopyTo($to) } finally { $to.Dispose() }
  } finally { $from.Dispose() }
  $script:count++
}
function Add-Tree([string]$folder, [string]$prefix, [string]$inside, [string]$leave) {
  $options = [System.IO.EnumerationOptions]::new()
  $options.AttributesToSkip = [System.IO.FileAttributes]::ReparsePoint
  $empty = $true
  foreach ($item in [System.IO.DirectoryInfo]::new($folder).EnumerateFileSystemInfos("*", $options)) {
    $empty = $false
    $relative = if ($inside) { "$inside/$($item.Name)" } else { $item.Name }
    if (($leave -and $relative -match $leave) -or ($prefix -eq "Sunbee-Studio" -and $superseded[$relative])) { continue }
    if ($item -is [System.IO.DirectoryInfo]) { Add-Tree $item.FullName $prefix $relative $leave }
    else { Add-File $item.FullName "$prefix/$relative" }
  }
  # git wants some of its empty folders back.
  if ($empty) { $null = $zip.CreateEntry("$prefix/$inside/") }
}

try {
  Add-Tree $root "Sunbee-Studio" "" $skip
  Add-File $dbCopy "Sunbee-Studio/data/sunbee.db"
  $tool = Join-Path (Split-Path $root) "capcut-mcp"
  if (Test-Path $tool) { Add-Tree $tool "capcut-mcp" "" '(^|/)node_modules$' }
  $memory = Join-Path $env:USERPROFILE ".claude\projects\$($root -replace '[:\\/]', '-')\memory"
  if (Test-Path $memory) { Add-Tree $memory "claude-memory" "" "" }
} finally {
  $zip.Dispose()
  Remove-Item -Recurse -Force $work
}
$size = (Get-Item $Out).Length
"{0} files, {1:N2} GB -> {2}" -f $count, ($size / 1GB), $Out
if ($size -gt 10e9) { "Over 10 GB: move some videos out of data\videos and pack again." }
