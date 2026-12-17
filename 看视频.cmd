@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PYTHONUTF8=1"
".local-tools\whisper\Scripts\python.exe" scripts\video.py --open %*
pause
