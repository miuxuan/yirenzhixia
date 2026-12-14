@echo off
cd /d "%~dp0"
where node >nul 2>&1 || set "PATH=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin;%PATH%"
node scripts/library.mjs build
if errorlevel 1 goto fail
start "" http://127.0.0.1:17826
node scripts/library.mjs serve
:fail
pause
