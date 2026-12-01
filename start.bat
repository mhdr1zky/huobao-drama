@echo off
setlocal
set "APP_ACTION=Toggle"
if /i "%~1"=="start" set "APP_ACTION=Start"
if /i "%~1"=="stop" set "APP_ACTION=Stop"
if /i "%~1"=="restart" set "APP_ACTION=Restart"
if /i "%~1"=="status" set "APP_ACTION=Status"
if not "%~1"=="" if "%APP_ACTION%"=="Toggle" goto usage
if /i "%~1"=="status" goto status
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-app.ps1" -Action %APP_ACTION% -Detach
exit /b %errorlevel%
:usage
echo Penggunaan: start.bat [start^|stop^|restart^|status]
exit /b 2
:status
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-app.ps1" -Action Status
exit /b %errorlevel%
