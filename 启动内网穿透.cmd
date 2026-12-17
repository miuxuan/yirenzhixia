@echo off
cd /d "%~dp0"
chcp 65001 >nul
set "PYTHONUTF8=1"
".local-tools\whisper\Scripts\python.exe" -u tueel.py
if errorlevel 1 pause
