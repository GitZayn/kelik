; Kelik upgrade-in-place: a new version installs over the old one.
; The old version is removed automatically by the one-click NSIS
; installer (same stable guid in package.json); the user never has
; to uninstall first. Settings, login, hearing engine and learning
; live in %APPDATA%\Kelik (Electron userData) and are NOT deleted
; on upgrade or uninstall (deleteAppDataOnUninstall: false).

!macro customInit
  ; If Kelik is running, close it so its files can be replaced.
  nsExec::ExecToLog 'taskkill /F /IM Kelik.exe /T'
  Sleep 500
!macroend

!macro customUnInstall
  ; Never delete user data here. %APPDATA%\Kelik keeps settings,
  ; local login, hearing engine cache and learned corrections, so
  ; reinstalling or upgrading picks up exactly where the user left.
!macroend
