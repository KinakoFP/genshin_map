@echo off
cd /d "%~dp0"
echo === Installation des dependances npm ===
call npm install || goto :erreur
echo === Compilation et lancement (Tauri, mode dev) ===
call npm run tauri dev || goto :erreur
goto :fin
:erreur
echo.
echo *** Une etape a echoue, voir le message ci-dessus ***
:fin
pause
