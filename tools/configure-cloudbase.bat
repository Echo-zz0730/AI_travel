@echo off
chcp 65001 >nul
cd /d "%~dp0\.."
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0configure-cloudbase.ps1"
if errorlevel 1 echo [CloudBase config] failed - read the message above.
echo.
pause
