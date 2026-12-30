[CmdletBinding()]
param(
  [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$url = 'http://127.0.0.1:4178/'
$logDir = Join-Path $env:TEMP 'shilian-launcher'
$inLog = Join-Path $logDir ("preview-{0}.in.log" -f $PID)
$outLog = Join-Path $logDir ("preview-{0}.out.log" -f $PID)
$errLog = Join-Path $logDir ("preview-{0}.err.log" -f $PID)

function Show-ErrorBox([string]$message) {
  Write-Host ''
  Write-Host ("[食练] " + $message) -ForegroundColor Red
  try {
    Add-Type -AssemblyName System.Windows.Forms -ErrorAction SilentlyContinue
    [void][System.Windows.Forms.MessageBox]::Show($message, '食练', 'OK', 'Error')
  } catch {
    try {
      $ws = New-Object -ComObject WScript.Shell
      [void]$ws.Popup($message, 0, '食练', 16)
    } catch { }
  }
}

function Test-App {
  try {
    $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
    return ($response.StatusCode -eq 200 -and $response.Content -match 'id="root"')
  } catch {
    return $false
  }
}

function Open-App {
  if (-not $NoBrowser) {
    Start-Process $url | Out-Null
  }
}

function Test-NodeVersion([string]$exe) {
  try {
    $text = (& $exe --version 2>$null | Out-String).Trim()
    if ($text -notmatch '^v(\d+)\.(\d+)') { return $false }
    $major = [int]$Matches[1]
    $minor = [int]$Matches[2]
    return ($major -gt 23 -or ($major -eq 22 -and $minor -ge 12) -or ($major -eq 20 -and $minor -ge 19))
  } catch {
    return $false
  }
}

function Find-Node {
  $candidates = New-Object System.Collections.Generic.List[string]
  if ($env:SHILIAN_NODE) {
    $candidates.Add([string]$env:SHILIAN_NODE)
  }

  # 先尝试 PATH 中可用的 node，再尝试 DSH 自带的运行时和 pnpm 下载的 Node。
  $commands = @(Get-Command node.exe -All -ErrorAction SilentlyContinue)
  foreach ($command in $commands) {
    if ($command.Source) {
      $candidates.Add([string]$command.Source)
    }
  }

  $runtimeRoot = Join-Path $env:USERPROFILE '.dsh\dsh-runtimes'
  if (Test-Path -LiteralPath $runtimeRoot) {
    Get-ChildItem -LiteralPath $runtimeRoot -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | ForEach-Object {
      $candidates.Add((Join-Path $_.FullName 'dependencies\node\bin\node.exe'))
    }
  }
  $candidates.Add((Join-Path $env:USERPROFILE '.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'))

  foreach ($pnpmRoot in @($env:PNPM_HOME, (Join-Path $env:LOCALAPPDATA 'pnpm'))) {
    if (-not $pnpmRoot) { continue }
    $versionsDir = Join-Path $pnpmRoot 'nodejs'
    if (-not (Test-Path -LiteralPath $versionsDir)) { continue }
    Get-ChildItem -LiteralPath $versionsDir -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | ForEach-Object {
      $candidates.Add((Join-Path $_.FullName 'node.exe'))
    }
  }

  foreach ($candidate in $candidates) {
    if (-not $candidate) { continue }
    if (-not (Test-Path -LiteralPath $candidate -PathType Leaf)) { continue }
    if (Test-NodeVersion $candidate) { return $candidate }
  }
  return $null
}

try {
  # 已经启动过：直接打开，不重复起第二个服务。
  if (Test-App) {
    Open-App
    exit 0
  }

  $distIndex = Join-Path $root 'dist\index.html'
  if (-not (Test-Path -LiteralPath $distIndex)) {
    Show-ErrorBox '找不到已构建的页面（dist\index.html）。请先在项目目录运行 pnpm build，然后再重试。'
    exit 1
  }

  $vite = Join-Path $root 'node_modules\vite\bin\vite.js'
  if (-not (Test-Path -LiteralPath $vite)) {
    Show-ErrorBox '找不到项目依赖（node_modules）。请先在项目目录运行 pnpm install，然后再重试。'
    exit 1
  }

  $node = Find-Node
  if (-not $node) {
    Show-ErrorBox '没有找到可用的 Node.js（需要 20.19+ 或 22.12+）。请先安装 Node.js，或运行 pnpm env use --global lts，然后重试。'
    exit 1
  }

  New-Item -ItemType Directory -Path $logDir -Force | Out-Null
  # 关闭子进程的标准输入，避免它继承启动器/批处理的管道句柄而不退出。
  New-Item -ItemType File -Path $inLog -Force | Out-Null
  $viteArgs = @("`"$vite`"", 'preview', '--host', '127.0.0.1', '--port', '4178', '--strictPort')
  $proc = Start-Process -FilePath $node -ArgumentList $viteArgs -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardInput $inLog -RedirectStandardOutput $outLog -RedirectStandardError $errLog

  $started = $false
  for ($i = 0; $i -lt 80; $i++) {
    Start-Sleep -Milliseconds 250
    if (Test-App) { $started = $true; break }
    if ($proc.HasExited) { break }
  }

  if (-not $started -and (Test-App)) {
    # 两次快速双击时，另一个启动器可能先一步把服务起好了。
    $started = $true
  }

  if (-not $started) {
    $detail = ''
    if (Test-Path -LiteralPath $errLog) {
      $detail = (Get-Content -LiteralPath $errLog -ErrorAction SilentlyContinue | Select-Object -Last 6) -join "`n"
    }
    if (-not $detail -and (Test-Path -LiteralPath $outLog)) {
      $detail = (Get-Content -LiteralPath $outLog -ErrorAction SilentlyContinue | Select-Object -Last 6) -join "`n"
    }
    $message = '启动本地服务失败。请确认 4178 端口没有被其他程序占用，然后重试。'
    if ($detail) { $message = $message + "`n`n" + $detail }
    Show-ErrorBox $message
    exit 1
  }

  Open-App
  exit 0
} catch {
  Show-ErrorBox ('启动时出错：' + $_.Exception.Message)
  exit 1
}
