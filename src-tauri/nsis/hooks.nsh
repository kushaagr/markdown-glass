!macro customInstall
  ; Register mdglass.exe into Windows App Paths
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\App Paths\mdglass.exe" "" "$INSTDIR\mdglass.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\App Paths\mdglass.exe" "Path" "$INSTDIR"
!macroend

!macro customUnInstall
  ; Remove the registry key on uninstall
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\App Paths\mdglass.exe"
!macroend