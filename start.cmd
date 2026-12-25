@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Setting up the factory. This happens only once.
  call npm install --no-fund --no-audit
)
call npm start -- %*
if errorlevel 1 pause
