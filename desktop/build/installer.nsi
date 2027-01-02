; Installer for the product desk program. Installs for the current Windows user only, no admin needed.
Unicode true
!define APPEXE "Product Desk.exe"
!define SHORT "ניהול מוצרים"
!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ProductDesk"

Name "${SHORT}"
OutFile "..\dist\ProductDesk-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Product Desk"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "${SHORT} ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Product Desk"
VIAddVersionKey "FileDescription" "Product Desk Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "CompanyName" "roip27"
VIAddVersionKey "LegalCopyright" "roip27"

!include "MUI2.nsh"
!ifndef ICON
  !define ICON "icon.ico"
!endif
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APPEXE}"
!define MUI_FINISHPAGE_RUN_TEXT "לפתוח את התוכנה עכשיו"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Hebrew"

Section "Install"
  nsExec::Exec 'taskkill /IM "${APPEXE}" /F'
  Sleep 500
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  SetOutPath "$INSTDIR"
  File /r "..\dist\win-unpacked\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  ; The store's own icon, kept on this computer by the program, is used for the shortcuts when it is there.
  StrCpy $0 "$INSTDIR\${APPEXE}"
  IfFileExists "$APPDATA\Product Desk\brand\icon.ico" 0 +2
    StrCpy $0 "$APPDATA\Product Desk\brand\icon.ico"
  CreateShortCut "$DESKTOP\${SHORT}.lnk" "$INSTDIR\${APPEXE}" "" "$0" 0
  CreateShortCut "$SMPROGRAMS\${SHORT}.lnk" "$INSTDIR\${APPEXE}" "" "$0" 0
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "${SHORT}"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "Publisher" "roip27"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\${APPEXE}"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
  ; A quiet update (started by the program itself) opens the program again when it is done.
  IfSilent 0 +2
    Exec '"$INSTDIR\${APPEXE}"'
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /IM "${APPEXE}" /F'
  Sleep 500
  Delete "$DESKTOP\${SHORT}.lnk"
  Delete "$SMPROGRAMS\${SHORT}.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNKEY}"
SectionEnd
