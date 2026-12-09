# CivicSense 公网链接看门狗（Cloudflare 隧道版）
# -------------------------------------------------------
# 作用：本地生产服务 + cloudflared 快速隧道保活，URL 写入 公网地址.txt
# 用法：powershell -ExecutionPolicy Bypass -File scripts\tunnel-watch-cloudflared.ps1
#
# 说明：
#   - 本机网络屏蔽了 QUIC(UDP)，必须用 --protocol http2 走 TCP
#   - 无账号的快速隧道没有可用性保证，进程或机器重启后地址会变

$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
$exe = 'D:\devtools\cloudflared\cloudflared.exe'
$log = Join-Path $root 'cloudflared.log'
$urlFile = Join-Path $root 'public-url.txt'
$port = 3100

function Test-LocalServer {
  try {
    (Invoke-WebRequest "http://127.0.0.1:$port/" -UseBasicParsing -TimeoutSec 8).StatusCode -eq 200
  } catch { $false }
}

function Start-LocalServer {
  $node = 'D:\devtools\node22'
  Start-Process -FilePath 'cmd.exe' `
    -ArgumentList '/c', "cd /d `"$root`" && set PATH=$node;%PATH% && npx next start -p $port >> server.log 2>&1" `
    -WindowStyle Hidden
}

function Get-TunnelUrl {
  if (-not (Test-Path $log)) { return $null }
  $content = Get-Content $log -Raw
  $m = [regex]::Match($content, 'https://(?!api\.|www\.)[a-z0-9][a-z0-9\-]*\.trycloudflare\.com')
  if ($m.Success) { return $m.Value }
  return $null
}

Write-Host 'CivicSense 隧道看门狗已启动，Ctrl+C 停止。'

while ($true) {
  if (-not (Test-LocalServer)) {
    Write-Host '本地服务未响应，正在启动…'
    Start-LocalServer
    Start-Sleep -Seconds 12
  }

  $running = Get-Process cloudflared -ErrorAction SilentlyContinue
  if (-not $running) {
    Write-Host '隧道进程不存在，正在重建（http2）…'
    Remove-Item $log, "$log.err" -ErrorAction SilentlyContinue
    Start-Process -FilePath $exe `
      -ArgumentList @('tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', "http://127.0.0.1:$port") `
      -RedirectStandardOutput $log -RedirectStandardError "$log.err" -WindowStyle Hidden
    Start-Sleep -Seconds 18
  }

  $url = Get-TunnelUrl
  if ($url -and ((Get-Content $urlFile -Raw -ErrorAction SilentlyContinue).Trim() -ne $url)) {
    Set-Content -Path $urlFile -Value $url -Encoding utf8
    Write-Host "公网地址：$url"
  }

  Start-Sleep -Seconds 20
}
