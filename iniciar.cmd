@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo No se ha encontrado Node.js.
  echo Instala Node.js 18 o superior desde https://nodejs.org y vuelve a ejecutar este archivo.
  pause
  exit /b 1
)
echo Iniciando el servidor local de Ajedrez...
node server.mjs
if errorlevel 1 pause
