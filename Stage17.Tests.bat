@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
echo Token Forecast Stage 17: static validation and full unit test run.
echo Live DSH GUI is not launched or changed.
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Stage17.Tests.ps1"
set "TF_RC=%ERRORLEVEL%"
echo.
if not defined TF_NO_PAUSE pause
exit /b %TF_RC%
