@echo off
setlocal
set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
cd /d "%~dp0"
npm run tauri build
if %errorlevel% neq 0 (
    pause
    exit /b %errorlevel%
)
echo Executavel em: %~dp0src-tauri\target\release\unreal-build-studio.exe
echo Instalador NSIS em: %~dp0src-tauri\target\release\bundle\nsis\
pause
