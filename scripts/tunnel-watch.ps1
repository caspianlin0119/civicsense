# CivicSense 公网链接看门狗
# ---------------------------------------------
# 作用：保持本地生产服务 + SSH 反向隧道存活，并把当前公网地址写入 公网地址.txt
# 用法：powershell -ExecutionPolicy Bypass -File scripts\tunnel-watch.ps1
#
# 说明：这是无需注册账号的临时分享方案。地址在重启后会变化；
#       需要长期固定地址请部署到 Vercel（见 README 第 9 节）。

$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
$ssh = 'C:\Windows\System32\OpenSSH\ssh.exe'
$tunnelLog = Join-Path $root 'tunnel.log'
$urlFile = Join-Path $root 'public-url.txt'
$port = 3100

function Test-LocalServer {
  try {
    $response = Invoke-WebRequest "http://127.0.0.1:$port/" -UseBasicParsing -TimeoutSec 8
    return $response.StatusCode -eq 200
  } catch {
    return $false
  }
}

function Start-LocalServer {
  $node = 'D:\devtools\node22'
  $env:Path = "$node;$env:Path"
  Start-Process -FilePath 'cmd.exe' `
    -ArgumentList '/c', "cd /d `"$root`" && set PATH=$node;%PATH% && npx next start -p $port >> server.log 2>&1" `
    -WindowStyle Hidden
}

Write-Host 'CivicSense 看门狗已启动，按 Ctrl+C 停止。'

while ($true) {
  if (-not (Test-LocalServer)) {
    Write-Host '本地服务未响应，正在启动…'
    Start-LocalServer
    Start-Sleep -Seconds 10
  }

  $sshProcess = Get-Process ssh -ErrorAction SilentlyContinue
  if (-not $sshProcess) {
    Write-Host '隧道已断开，正在重建…'
    Remove-Item $tunnelLog -ErrorAction SilentlyContinue
    $args = @(
      '-tt',
      '-o', 'StrictHostKeyChecking=no',
      '-o', 'UserKnownHostsFile=/dev/null',
      '-o', 'ServerAliveInterval=20',
      '-o', 'ServerAliveCountMax=3',
      '-o', 'ExitOnForwardFailure=yes',
      '-R', "80:localhost:$port",
      'serveo.net'
    )
    Start-Process -FilePath $ssh -ArgumentList $args `
      -RedirectStandardOutput $tunnelLog -RedirectStandardError "$tunnelLog.err" -WindowStyle Hidden
    Start-Sleep -Seconds 14
  }

  if (Test-Path $tunnelLog) {
    $content = Get-Content $tunnelLog -Raw
    if ($content -match 'https://[a-z0-9\-]+\.serveousercontent\.com') {
      $url = $matches[0]
      if (-not (Test-Path $urlFile) -or (Get-Content $urlFile -Raw).Trim() -ne $url) {
        Set-Content -Path $urlFile -Value $url -Encoding utf8
        Write-Host "公网地址：$url"
      }
    }
  }

  Start-Sleep -Seconds 20
}

