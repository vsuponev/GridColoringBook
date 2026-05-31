@echo off
setlocal
cd /d "%~dp0"

echo === Building production bundle...
call npm run build
if errorlevel 1 (
  echo.
  echo Build failed. See errors above.
  pause
  exit /b 1
)

echo.
echo === Starting LAN preview on port 4173.
echo === Open the printed http://192.168.x.y:4173 URL from any device on this network.
echo === If this is the first run, Windows may ask whether to allow Node.js
echo === through the firewall on Private networks — choose Allow.
echo === Press Ctrl+C to stop.
echo.
call npm run preview
endlocal