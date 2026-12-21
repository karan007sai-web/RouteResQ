@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  py -3.12 -m venv .venv || python -m venv .venv || goto fail
)
if not exist ".venv\installed" (
  .venv\Scripts\python.exe -m pip install -r requirements.txt || goto fail
  echo ready>.venv\installed
)
echo Open http://127.0.0.1:8000 in one browser tab. Press Ctrl+C to stop.
.venv\Scripts\python.exe -m uvicorn server:app --host 127.0.0.1 --port 8000
if errorlevel 1 goto fail
exit /b
:fail
echo Check that Python 3.12 is installed and port 8000 is free. First launch needs internet.
pause
