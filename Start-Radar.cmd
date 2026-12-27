@echo off
setlocal
cd /d "%~dp0"
if not exist "runtime\.venv\Scripts\python.exe" (
  echo Prepare the full environment as described in integration\README.md.
  pause
  exit /b 1
)
node integration\radar\build.mjs
if errorlevel 1 (
  echo Cannot build the radar. Check Node and runtime\app\frontend\node_modules.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:8902/radar/
"runtime\.venv\Scripts\python.exe" -B -X utf8 integration\radar_api.py --port 8902
if errorlevel 1 pause
