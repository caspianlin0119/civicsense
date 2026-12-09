@echo off
chcp 65001 >nul
title CivicSense 公网分享

rem 生成一个无需账号即可访问的公网地址，并保持隧道存活。
rem 当前地址会写入同目录的 public-url.txt。

cd /d "%~dp0"

echo ============================================================
echo   正在启动本地服务与公网隧道…
echo   几秒后窗口里会打印 https://xxxx.serveousercontent.com
echo   这个地址可以直接发给别人；关闭窗口后链接失效。
echo ============================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\tunnel-watch.ps1"

pause
