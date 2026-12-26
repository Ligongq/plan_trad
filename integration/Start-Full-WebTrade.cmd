@echo off
setlocal
cd /d "%~dp0.."
if not exist "runtime\.venv\Scripts\python.exe" (
  echo Prepare the local environment as described in integration\README.md.
  exit /b 1
)
echo Open http://127.0.0.1:8901/web-trade when the server is ready.
"runtime\.venv\Scripts\python.exe" -B -X utf8 integration\start_full_app.py --app runtime\app %*
