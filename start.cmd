@echo off
chcp 65001 >nul
setlocal
title CivicSense 开发服务器

rem 本机未全局安装 Node.js 时，使用便携运行时（可用 NODE_HOME 覆盖）
if defined NODE_HOME set "PATH=%NODE_HOME%;%PATH%"
if exist "D:\devtools\node22\node.exe" set "PATH=D:\devtools\node22;%PATH%"

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未找到 Node.js。请安装 Node.js 20.9+，或把 NODE_HOME 指向 node.exe 所在目录。
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo 首次运行，正在安装依赖...
  call npm install --no-audit --no-fund || (pause & exit /b 1)
)

if not exist ".env.local" (
  echo 未找到 .env.local，正在从 .env.example 生成...
  copy ".env.example" ".env.local" >nul
)

echo.
echo   CivicSense 正在启动： http://localhost:3000
echo   管理后台：           http://localhost:3000/admin
echo   演示账号：           admin@civicsense.local / CivicSense2026
echo.
start "" http://localhost:3000
call npm run dev

pause
