@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 异人志 - 本地资料库
where node >nul 2>&1 || set "PATH=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin;%PATH%"
set "YIREN_OPEN=1"
node scripts/library.mjs serve
if errorlevel 1 pause
