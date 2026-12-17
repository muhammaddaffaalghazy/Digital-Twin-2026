@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
set "PY="
rem --- cari Python asli (bukan shortcut Microsoft Store) ---
for %%P in ("%USERPROFILE%\anaconda3\python.exe" "%USERPROFILE%\miniconda3\python.exe" "%LOCALAPPDATA%\anaconda3\python.exe" "%LOCALAPPDATA%\miniconda3\python.exe" "C:\ProgramData\anaconda3\python.exe" "C:\ProgramData\miniconda3\python.exe" "%USERPROFILE%\AppData\Local\Programs\Python\Launcher\py.exe" "C:\Windows\py.exe") do (
  if not defined PY if exist %%P set "PY=%%~P"
)
if not defined PY for /d %%D in ("%LOCALAPPDATA%\Programs\Python\Python3*") do if not defined PY if exist "%%D\python.exe" set "PY=%%D\python.exe"
if not defined PY for /d %%D in ("C:\Program Files\QGIS*") do if not defined PY for /d %%E in ("%%D\apps\Python3*") do if not defined PY if exist "%%E\python.exe" set "PY=%%E\python.exe"
if not defined PY (
  echo Python tidak ketemu otomatis.
  echo Buka "Anaconda Prompt" ^(atau terminal yang biasa kamu pakai untuk server Cesium^), lalu ketik:
  echo    cd /d "%~dp0"
  echo    python -m http.server 8002
  echo lalu buka http://localhost:8002/index_digital_twin.html
  pause
  exit /b
)
echo Python: %PY%
echo Digital Twin KIPP (Peta = MapLibre, Twin = Cesium): http://localhost:8002/index_digital_twin.html
echo JANGAN tutup jendela ini selama web dipakai.
start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 3; Start-Process ('http://localhost:8002/index_digital_twin.html?v=' + (Get-Date -Format yyyyMMddHHmmss))"
if exist server_kipp.py goto srvkipp
"%PY%" -m http.server 8002
goto selesai
:srvkipp
"%PY%" server_kipp.py 8002
:selesai
echo.
echo Server berhenti. Kalau ada pesan error di atas, screenshot dan kirim ke Claude.
pause
