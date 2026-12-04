@echo off
cd /d "%~dp0"
set PY_EXE=C:\Users\david\.platformio\python3\python.exe
if not exist "%PY_EXE%" set PY_EXE=python
echo Iniciando servidor web en http://localhost:8080 ...
start "" http://localhost:8080
"%PY_EXE%" server.py
pause
