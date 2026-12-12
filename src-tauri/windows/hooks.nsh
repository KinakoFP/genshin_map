; Installer hooks (tauri.conf.json > bundle.windows.nsis.installerHooks).
;
; The app was called "Carnet de Teyvat" up to 0.3.x. NSIS installs per
; product name, so updating to "Astrolabe" puts it in a new folder: once
; installed, silently remove the old copy (program files and shortcuts
; only; saved data lives under the unchanged identifier and is kept).
!macro NSIS_HOOK_POSTINSTALL
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Carnet de Teyvat" "UninstallString"
  StrCmp $0 "" carnet_done
    ExecWait '$0 /S'
  carnet_done:
!macroend
