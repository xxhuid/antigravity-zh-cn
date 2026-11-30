param(
  [string]$AppPath = "",
  [int]$Port = 9222,
  [switch]$CreateShortcut,
  [switch]$Rebuild,
  [string]$ShortcutPath = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$LauncherJs = Join-Path $PSScriptRoot "launch.mjs"

function Resolve-AntigravityExe {
  param(
    [string]$ExplicitPath,
    $ShellObj
  )

  $candidates = @()
  if ($ExplicitPath) { $candidates += $ExplicitPath }
  if ($env:ANTIGRAVITY_APP_PATH) { $candidates += $env:ANTIGRAVITY_APP_PATH }

  $localAppData = if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { Join-Path $HOME "AppData\Local" }
  $programFiles = if ($env:ProgramFiles) { $env:ProgramFiles } else { "C:\Program Files" }

  $candidates += @(
    (Join-Path $localAppData "Programs\Antigravity\Antigravity.exe"),
    (Join-Path $localAppData "Programs\Google Antigravity\Antigravity.exe"),
    (Join-Path $localAppData "Antigravity\Antigravity.exe"),
    (Join-Path $programFiles "Antigravity\Antigravity.exe"),
    (Join-Path $programFiles "Google\Antigravity\Antigravity.exe")
  )

  foreach ($base in @(
    (Join-Path $localAppData "Antigravity"),
    (Join-Path $localAppData "Google Antigravity")
  )) {
    if (Test-Path -LiteralPath $base -PathType Container) {
      $appDirs = Get-ChildItem -LiteralPath $base -Directory -Filter "app-*" -ErrorAction SilentlyContinue |
        Sort-Object Name -Descending
      foreach ($dir in $appDirs) {
        $candidates += (Join-Path $dir.FullName "Antigravity.exe")
      }
    }
  }

  foreach ($c in $candidates) {
    if ($c -and (Test-Path -LiteralPath $c -PathType Leaf)) {
      return (Resolve-Path -LiteralPath $c).Path
    }
  }

  # Fallback: inspect existing official Antigravity shortcut (handles custom install drives)
  if ($ShellObj) {
    $officialShortcuts = @(
      (Join-Path ([Environment]::GetFolderPath("Desktop")) "Antigravity.lnk"),
      (Join-Path ([Environment]::GetFolderPath("CommonDesktopDirectory")) "Antigravity.lnk"),
      (Join-Path ([Environment]::GetFolderPath("Programs")) "Antigravity.lnk"),
      (Join-Path ([Environment]::GetFolderPath("Programs")) "Antigravity\Antigravity.lnk")
    )
    foreach ($lnk in $officialShortcuts) {
      if ($lnk -and (Test-Path -LiteralPath $lnk -PathType Leaf)) {
        try {
          $existing = $ShellObj.CreateShortcut($lnk)
          if ($existing.TargetPath -and (Test-Path -LiteralPath $existing.TargetPath -PathType Leaf)) {
            return (Resolve-Path -LiteralPath $existing.TargetPath).Path
          }
          if ($existing.IconLocation) {
            $iconFile = ($existing.IconLocation -split ",")[0].Trim()
            if ($iconFile -and (Test-Path -LiteralPath $iconFile -PathType Leaf)) {
              return (Resolve-Path -LiteralPath $iconFile).Path
            }
          }
        } catch {
          # Ignore unreadable shortcut
        }
      }
    }
  }

  return ""
}

if ($CreateShortcut) {
  $Desktop = [Environment]::GetFolderPath("Desktop")
  $TargetShortcutPath = if ($ShortcutPath -ne "") { $ShortcutPath } else { Join-Path $Desktop "Antigravity (中文版).lnk" }
  $WshShell = New-Object -ComObject WScript.Shell
  $Shortcut = $WshShell.CreateShortcut($TargetShortcutPath)
  $Shortcut.TargetPath = "powershell.exe"

  $ShortcutArgs = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSCommandPath`""
  if ($AppPath -ne "") {
    $ShortcutArgs += " -AppPath `"$AppPath`""
  }
  if ($Port -ne 9222) {
    $ShortcutArgs += " -Port $Port"
  }
  $Shortcut.Arguments = $ShortcutArgs
  $Shortcut.WorkingDirectory = $RepoRoot
  $Shortcut.WindowStyle = 7
  $Shortcut.Description = "Launch Google Antigravity with Chinese / Multi-Language UI"

  $IconExe = Resolve-AntigravityExe -ExplicitPath $AppPath -ShellObj $WshShell
  if ($IconExe) {
    $Shortcut.IconLocation = "$IconExe,0"
  }

  $Shortcut.Save()
  Write-Host "[OK] 已在桌面创建快捷方式: $TargetShortcutPath" -ForegroundColor Green
  if ($IconExe) {
    Write-Host "[OK] 已应用 Antigravity 客户端图标: $IconExe" -ForegroundColor Green
  } else {
    Write-Host "[WARN] 未自动检测到 Antigravity.exe，快捷方式暂使用默认图标；可传入 -AppPath 指定客户端路径后重新创建。" -ForegroundColor Yellow
  }
  exit 0
}

$NodeArgs = @($LauncherJs, "--port", "$Port")
if ($AppPath -ne "") {
  $NodeArgs += @("--app", $AppPath)
}
if ($Rebuild) {
  $NodeArgs += "--rebuild"
}

& node @NodeArgs
