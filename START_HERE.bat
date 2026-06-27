@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install Node.js 22.5 or newer, then run this file again.
  pause
  exit /b 1
)

for /f "tokens=*" %%i in ('node -v') do set NODE_VERSION=%%i
echo Using Node.js %NODE_VERSION%

if not exist package.json (
  echo ERROR: package.json is missing.
  echo Open the folder that directly contains package.json and run START_HERE.bat there.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Installing app packages from the public npm registry...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo Installation failed. Delete node_modules and package-lock.json, then try again.
    pause
    exit /b 1
  )
)

start "" cmd /c "timeout /t 4 /nobreak >nul & start http://localhost:3000"
echo Starting Appliance Business Tracker...
call npm run dev
