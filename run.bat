@echo off
setlocal enabledelayedexpansion
title BMU Chat Assistant - Local Launcher
color 0A

echo ============================================================
echo    BMU Academic Assistant 2.0 - Starting Local Stack...
echo ============================================================
echo.

:: Navigate to the project directory
cd /d "%~dp0"

:: Auto-detect proper Python interpreter (prioritizing venv, then Python 3.10 with installed ML stack)
set "PYTHON_CMD="
set "PIP_CMD="

if exist "venv\Scripts\python.exe" (
    "venv\Scripts\python.exe" -c "import fastapi, langgraph, chromadb" >nul 2>&1
    if !ERRORLEVEL! EQU 0 (
        set "PYTHON_CMD=%~dp0venv\Scripts\python.exe"
        set "PIP_CMD=%~dp0venv\Scripts\python.exe -m pip"
    )
)

if "%PYTHON_CMD%"=="" (
    py -3.10 -c "import fastapi, langgraph, chromadb" >nul 2>&1
    if !ERRORLEVEL! EQU 0 (
        set "PYTHON_CMD=py -3.10"
        set "PIP_CMD=py -3.10 -m pip"
    )
)

if "%PYTHON_CMD%"=="" (
    if exist "%LOCALAPPDATA%\Programs\Python\Python310\python.exe" (
        "%LOCALAPPDATA%\Programs\Python\Python310\python.exe" -c "import fastapi, langgraph, chromadb" >nul 2>&1
        if !ERRORLEVEL! EQU 0 (
            set "PYTHON_CMD=%LOCALAPPDATA%\Programs\Python\Python310\python.exe"
            set "PIP_CMD=%LOCALAPPDATA%\Programs\Python\Python310\python.exe -m pip"
        )
    )
)

if "%PYTHON_CMD%"=="" (
    py -c "import fastapi, langgraph, chromadb" >nul 2>&1
    if !ERRORLEVEL! EQU 0 (
        set "PYTHON_CMD=py"
        set "PIP_CMD=py -m pip"
    )
)

if "%PYTHON_CMD%"=="" (
    python -c "import fastapi, langgraph, chromadb" >nul 2>&1
    if !ERRORLEVEL! EQU 0 (
        set "PYTHON_CMD=python"
        set "PIP_CMD=python -m pip"
    ) else (
        if exist "%LOCALAPPDATA%\Programs\Python\Python310\python.exe" (
            set "PYTHON_CMD=%LOCALAPPDATA%\Programs\Python\Python310\python.exe"
            set "PIP_CMD=%LOCALAPPDATA%\Programs\Python\Python310\python.exe -m pip"
        ) else (
            set "PYTHON_CMD=python"
            set "PIP_CMD=python -m pip"
        )
    )
)

echo Using Python: %PYTHON_CMD%
echo.

:: Step 1: Verify Python dependencies (install only if missing)
echo [1/4] Checking Python dependencies...
%PYTHON_CMD% -c "import fastapi, uvicorn, langgraph, chromadb, sentence_transformers" >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo       Installing missing Python packages from requirements.txt...
    %PIP_CMD% install -r requirements.txt --quiet
    if !ERRORLEVEL! NEQ 0 (
        echo [ERROR] Failed to install Python dependencies.
        pause
        exit /b 1
    )
)
echo       Python environment ready!
echo.

:: Step 2: Ensure React University Portal production bundle is built
echo [2/4] Checking React University Portal build (frontend-react\dist)...
if not exist "frontend-react\dist\index.html" (
    where npm >nul 2>&1
    if !ERRORLEVEL! EQU 0 (
        echo       Building React frontend for /dashboard/...
        pushd frontend-react
        if not exist "node_modules" call npm install
        call npm run build
        popd
    ) else (
        echo       [WARN] Node/npm not found; FastAPI will serve legacy frontend\ fallback.
    )
) else (
    echo       React production build found (frontend-react\dist).
)
echo.

:: Step 3: Clear existing processes on ports 8000, 8001, 8002, and 6006
echo [3/4] Starting BMU microservices and observability...
echo       Clearing ports 8000, 8001, 8002, and 6006...
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 8000,8001,8002,6006 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }" 2>nul
timeout /t 2 /nobreak >nul

echo       Starting Arize Phoenix Observability on port 6006...
start "BMU-Phoenix-Tracing" /min cmd /c "%PYTHON_CMD% phoenix_service.py"

echo       Starting BGE-1024 Retrieval Microservice on port 8001...
start "BMU-Retrieval-Microservice" /min cmd /c "%PYTHON_CMD% retrieval_service.py"

echo       Starting Ingestion Microservice on port 8002...
start "BMU-Ingestion-Microservice" /min cmd /c "%PYTHON_CMD% ingestion_service.py"

echo       Starting FastAPI Orchestrator & React Portal on port 8000...
start "BMU-Backend" /min cmd /c "%PYTHON_CMD% semantic.py"

:: Wait for servers to boot up (up to 90s for BGE-1024 cold load)
echo       Waiting for services to initialize...
set RETRIES=0
:healthcheck
timeout /t 3 /nobreak >nul
set /a RETRIES+=1
curl -sf http://127.0.0.1:8001/health >nul 2>&1
set RETRIEVAL_OK=%ERRORLEVEL%
curl -sf http://127.0.0.1:8000/health >nul 2>&1
set BACKEND_OK=%ERRORLEVEL%

if !RETRIEVAL_OK! EQU 0 if !BACKEND_OK! EQU 0 goto servers_ready
if !RETRIES! GEQ 30 (
    echo [ERROR] Backend or Retrieval microservice did not respond within 90 seconds.
    echo         Check your .env file and minimized service windows for errors.
    pause
    exit /b 1
)
echo       Still loading BGE-1024 / FastAPI... (attempt !RETRIES!/30)
goto healthcheck

:servers_ready
echo       Arize Phoenix Observability:  http://127.0.0.1:6006
echo       BGE-1024 Retrieval Service:   http://127.0.0.1:8001
echo       Ingestion Service:            http://127.0.0.1:8002
echo       BMU React Academic Portal:    http://127.0.0.1:8000/dashboard/
echo.

:: Step 4: Open the React University Portal in the default browser
echo [4/4] Opening BMU React University Portal in browser...
start "" "http://127.0.0.1:8000/dashboard/"
echo       Portal opened!
echo.

echo ============================================================
echo    BMU Academic Assistant 2.0 is READY!
echo ============================================================
echo.
echo    React University Portal: http://127.0.0.1:8000/dashboard/
echo    Legacy UI Backup:        http://127.0.0.1:8000/legacy/
echo    Backend API Docs:        http://127.0.0.1:8000/docs
echo    Retrieval Service:       http://127.0.0.1:8001/health
echo    Ingestion Service:       http://127.0.0.1:8002/health
echo    Arize Phoenix Tracing:   http://127.0.0.1:6006
echo.
echo    Press any key to STOP all local services...
echo ============================================================
pause >nul

:: Shutdown: kill all services cleanly
echo.
echo Shutting down local BMU services...
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 8000,8001,8002,6006 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }" 2>nul
echo Done. Goodbye!
timeout /t 2 /nobreak >nul
