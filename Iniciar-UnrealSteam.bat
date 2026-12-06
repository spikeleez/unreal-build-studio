@echo off
setlocal
set "EXE=%~dp0src-tauri\target\release\unreal-build-studio.exe"
if exist "%EXE%" (
    start "" "%EXE%"
    exit /b 0
)
set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
cd /d "%~dp0"
npm run tauri dev
