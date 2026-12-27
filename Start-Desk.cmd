@echo off
setlocal
cd /d "%~dp0"
echo Web-Trade http://127.0.0.1:8910/web-trade
"runtime\.venv\Scripts\python.exe" -B -X utf8 integration\desk.py %*
if errorlevel 1 pause
