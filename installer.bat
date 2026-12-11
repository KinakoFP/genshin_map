@echo off
rem Installe Carnet de Teyvat comme une vraie application Windows :
rem compile l'installateur, l'execute, puis lance l'application.
rem Ensuite : menu Demarrer ou recherche Windows, tapez "Carnet de Teyvat".
chcp 65001 >nul
cd /d "%~dp0"

where npm >nul 2>nul || (echo *** Node.js est requis : https://nodejs.org & goto :erreur)
where cargo >nul 2>nul || (echo *** Rust est requis : https://rustup.rs & goto :erreur)

echo === 1/3 Installation des dependances npm ===
call npm install || goto :erreur

echo === 2/3 Compilation de l'installateur (quelques minutes la premiere fois) ===
rem Avec la cle de signature des mises a jour (generee une fois, voir README),
rem l'installateur est signe ; sans elle on compile sans les fichiers de mise a jour.
set "KEY=%USERPROFILE%\.tauri\carnet-de-teyvat.key"
if exist "%KEY%" (
  set "TAURI_SIGNING_PRIVATE_KEY=%KEY%"
  set "TAURI_SIGNING_PRIVATE_KEY_PASSWORD="
  call npm run tauri build || goto :erreur
) else (
  call npm run tauri build -- --config "{\"bundle\":{\"createUpdaterArtifacts\":false}}" || goto :erreur
)

set "SETUP="
for %%F in ("src-tauri\target\release\bundle\nsis\*-setup.exe") do set "SETUP=%%~fF"
if not defined SETUP (echo *** Installateur introuvable dans src-tauri\target\release\bundle\nsis & goto :erreur)

echo === 3/3 Installation de "%SETUP%" ===
"%SETUP%" /S || goto :erreur

set "APP=%LOCALAPPDATA%\Carnet de Teyvat\carnet-de-teyvat.exe"
if not exist "%APP%" for %%F in ("%LOCALAPPDATA%\Carnet de Teyvat\*.exe") do if /i not "%%~nF"=="uninstall" set "APP=%%~fF"
echo.
echo Installe. Lancez-le depuis le menu Demarrer ou la recherche Windows : "Carnet de Teyvat".
if exist "%APP%" start "" "%APP%"
goto :fin

:erreur
echo.
echo *** Une etape a echoue, voir le message ci-dessus ***
pause
exit /b 1

:fin
timeout /t 5 >nul
