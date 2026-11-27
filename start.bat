@echo off
setlocal
title DeepFish v2
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required. Install Node.js 20 or newer first.
  pause
  exit /b 1
)

if not exist ".env" (
  if exist ".env.example" (
    echo Creating .env from .env.example...
    copy ".env.example" ".env" >nul
  )
)

if not exist "node_modules" (
  echo Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)

echo.
echo DeepFish v2
echo Web: http://127.0.0.1:5173
echo API: http://127.0.0.1:3001
echo Browser will open when the web server is ready.
echo Close this window to stop the app.
echo.

start "" powershell -NoProfile -WindowStyle Hidden -Command "$u='http://127.0.0.1:5173'; for($i=0;$i -lt 60;$i++){ try { $r=Invoke-WebRequest -UseBasicParsing $u -TimeoutSec 2; if($r.StatusCode -eq 200){ Start-Process $u; break } } catch {}; Start-Sleep -Milliseconds 500 }"

call npm run dev

echo.
echo DeepFish stopped.
pause
