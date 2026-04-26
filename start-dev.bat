@echo off
setlocal
cd /d "%~dp0"
start "" http://127.0.0.1:5173/
npm run dev -- --port 5173
