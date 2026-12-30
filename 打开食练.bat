@echo off
chcp 65001 >nul
setlocal
set "SHILIAN_ROOT=%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SHILIAN_ROOT%tools\launch.ps1" %*
if errorlevel 1 (
  echo.
  pause
)
endlocal
