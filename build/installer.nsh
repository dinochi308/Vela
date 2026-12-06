; Vela NSIS customization, included via nsis.include.
;
; Background: appId stays com.foliomd.viewer for upgrade compatibility, so the
; GUID (and therefore INSTALL_REGISTRY_KEY = Software\{APP_GUID}) is shared
; with the old FolioMD install. That registry key still holds the old FolioMD
; InstallLocation, which electron-builder's multiUser.nsh uses to pre-fill
; $INSTDIR -- the reason upgraded users see a "folio" default path.
;
; What this script does:
;   1. customInit -- after initMultiUser prefilled $INSTDIR from the old
;      InstallLocation, force the modern per-user default
;      (%LOCALAPPDATA%\Programs\Vela) for upgraded installs. Fresh installs
;      already get this default from electron-builder (APP_FILENAME = "Vela").
;   2. customInstall -- remember the legacy directory in the registry
;      (LegacyFolioDir) and clean it up with a fixed list of program-file
;      deletions (never recursive): only when it still contains the old
;      packaged program and NO user documents (.md/.markdown/.txt at the top
;      level). Whatever cannot be matched by the fixed list -- including user
;      files in subfolders -- stays behind and the directory survives.
;      File associations and Start Menu shortcuts are written by
;      electron-builder against the NEW $INSTDIR, so they point to the new
;      location automatically.
;   3. customUnInstall -- repeat the same guarded cleanup for leftovers and
;      drop the LegacyFolioDir note.
;
; NOTE: this file is included BEFORE electron-builder's own templates, so
; function bodies must use plain NSIS syntax only (no LogicLib ${If}, no MUI
; macros -- those are not defined yet at this point in the script).
; StrCmp is case-insensitive, which suits Windows path comparison.
; The script is compiled twice (installer / BUILD_UNINSTALLER); each side's
; functions are wrapped so the other compilation never sees unreferenced code.

Var VelaLegacyDir  ; legacy FolioMD-era install location ("" when fresh)
Var UserDocsFound   ; "1" when the legacy dir contains user documents
Var VelaFindHandle
Var VelaFindName


!ifndef BUILD_UNINSTALLER

!macro customInit
  ReadRegStr $VelaLegacyDir HKCU "${INSTALL_REGISTRY_KEY}" "InstallLocation"
  StrCmp $VelaLegacyDir "" vela_init_done 0
  ; Only override when the prefill came from the legacy location.
  StrCmp $INSTDIR "$VelaLegacyDir" vela_init_reset vela_init_done
vela_init_reset:
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\Vela"
vela_init_done:
!macroend


Function DetectUserDocsInLegacyDir
  StrCpy $UserDocsFound "0"
  FindFirst $VelaFindHandle $VelaFindName "$VelaLegacyDir\*.md"
  StrCmp $VelaFindName "" vela_docs_mdown 0
  StrCpy $UserDocsFound "1"
  FindClose $VelaFindHandle
  Return
vela_docs_mdown:
  FindClose $VelaFindHandle
  FindFirst $VelaFindHandle $VelaFindName "$VelaLegacyDir\*.markdown"
  StrCmp $VelaFindName "" vela_docs_txt 0
  StrCpy $UserDocsFound "1"
  FindClose $VelaFindHandle
  Return
vela_docs_txt:
  FindClose $VelaFindHandle
  FindFirst $VelaFindHandle $VelaFindName "$VelaLegacyDir\*.txt"
  StrCmp $VelaFindName "" vela_docs_none 0
  StrCpy $UserDocsFound "1"
  FindClose $VelaFindHandle
  Return
vela_docs_none:
  FindClose $VelaFindHandle
  Return
FunctionEnd


; Requires: $VelaLegacyDir set. Safe to call repeatedly.
; Four guards decide WHETHER to clean at all: legacy dir non-empty, not the
; current $INSTDIR, still contains the packaged program, and no user documents
; at the top level. The HOW is fixed-list deletion only -- never recursive:
; unknown files (including user files inside subfolders) simply stay behind
; and the directory survives whenever it cannot be fully emptied.
Function CleanupLegacyInstallDir
  StrCmp $VelaLegacyDir "" vela_clean_done 0
  ; Never touch the directory we are installing into right now.
  StrCmp $VelaLegacyDir "$INSTDIR" vela_clean_done 0
  ; Only proceed when it still contains the packaged program, i.e. it is the
  ; old app directory and not an arbitrary folder the user happens to have.
  IfFileExists "$VelaLegacyDir\FolioMD.exe" vela_clean_has_exe 0
  IfFileExists "$VelaLegacyDir\Vela.exe" vela_clean_has_exe 0
  Goto vela_clean_done
vela_clean_has_exe:
  ; User documents guard: any .md/.markdown/.txt at the top level means the
  ; user keeps files there -- leave the whole directory untouched.
  Call DetectUserDocsInLegacyDir
  StrCmp $UserDocsFound "0" vela_clean_files 0
  Goto vela_clean_done
vela_clean_files:
  ; Fixed list of packaged-program artifacts (non-recursive Delete only).
  Delete "$VelaLegacyDir\FolioMD.exe"
  Delete "$VelaLegacyDir\Vela.exe"
  Delete "$VelaLegacyDir\Uninstall *.exe"
  Delete "$VelaLegacyDir\chrome_crashpad_handler.exe"
  Delete "$VelaLegacyDir\*.dll"
  Delete "$VelaLegacyDir\*.pak"
  Delete "$VelaLegacyDir\*.dat"
  Delete "$VelaLegacyDir\*.bin"
  Delete "$VelaLegacyDir\LICENSE"
  Delete "$VelaLegacyDir\LICENSES.chromium.html"
  Delete "$VelaLegacyDir\locales\*.*"
  Delete "$VelaLegacyDir\resources\*.*"
  ; Empty known subdirectories bottom-up. RMDir only removes EMPTY
  ; directories, so leftovers (e.g. deep app.asar.unpacked trees or user
  ; subfolders) keep the directory alive instead of being wiped recursively.
  RMDir "$VelaLegacyDir\resources\app.asar.unpacked"
  RMDir "$VelaLegacyDir\resources"
  RMDir "$VelaLegacyDir\locales"
  RMDir "$VelaLegacyDir"
  ; Legacy shortcuts from the FolioMD era (current-name shortcuts are
  ; overwritten by this install itself).
  Delete "$SMPROGRAMS\FolioMD.lnk"
  Delete "$DESKTOP\FolioMD.lnk"
vela_clean_done:
  Return
FunctionEnd


!macro customInstall
  StrCmp $VelaLegacyDir "" vela_inst_done 0
  StrCmp $VelaLegacyDir "$INSTDIR" vela_inst_done 0
  ; Let the uninstaller finish any leftover cleanup later.
  WriteRegStr HKCU "${INSTALL_REGISTRY_KEY}" "LegacyFolioDir" "$VelaLegacyDir"
  Call CleanupLegacyInstallDir
vela_inst_done:
!macroend


!else ; BUILD_UNINSTALLER

Function un.DetectUserDocsInLegacyDir
  StrCpy $UserDocsFound "0"
  FindFirst $VelaFindHandle $VelaFindName "$VelaLegacyDir\*.md"
  StrCmp $VelaFindName "" vela_udocs_mdown 0
  StrCpy $UserDocsFound "1"
  FindClose $VelaFindHandle
  Return
vela_udocs_mdown:
  FindClose $VelaFindHandle
  FindFirst $VelaFindHandle $VelaFindName "$VelaLegacyDir\*.markdown"
  StrCmp $VelaFindName "" vela_udocs_txt 0
  StrCpy $UserDocsFound "1"
  FindClose $VelaFindHandle
  Return
vela_udocs_txt:
  FindClose $VelaFindHandle
  FindFirst $VelaFindHandle $VelaFindName "$VelaLegacyDir\*.txt"
  StrCmp $VelaFindName "" vela_udocs_none 0
  StrCpy $UserDocsFound "1"
  FindClose $VelaFindHandle
  Return
vela_udocs_none:
  FindClose $VelaFindHandle
  Return
FunctionEnd


; Uninstaller twin of CleanupLegacyInstallDir (fixed-list deletion only,
; never recursive; same four guards).
Function un.CleanupLegacyInstallDir
  StrCmp $VelaLegacyDir "" vela_uclean_done 0
  StrCmp $VelaLegacyDir "$INSTDIR" vela_uclean_done 0
  IfFileExists "$VelaLegacyDir\FolioMD.exe" vela_uclean_has_exe 0
  IfFileExists "$VelaLegacyDir\Vela.exe" vela_uclean_has_exe 0
  Goto vela_uclean_done
vela_uclean_has_exe:
  Call un.DetectUserDocsInLegacyDir
  StrCmp $UserDocsFound "0" vela_uclean_files 0
  Goto vela_uclean_done
vela_uclean_files:
  Delete "$VelaLegacyDir\FolioMD.exe"
  Delete "$VelaLegacyDir\Vela.exe"
  Delete "$VelaLegacyDir\Uninstall *.exe"
  Delete "$VelaLegacyDir\chrome_crashpad_handler.exe"
  Delete "$VelaLegacyDir\*.dll"
  Delete "$VelaLegacyDir\*.pak"
  Delete "$VelaLegacyDir\*.dat"
  Delete "$VelaLegacyDir\*.bin"
  Delete "$VelaLegacyDir\LICENSE"
  Delete "$VelaLegacyDir\LICENSES.chromium.html"
  Delete "$VelaLegacyDir\locales\*.*"
  Delete "$VelaLegacyDir\resources\*.*"
  RMDir "$VelaLegacyDir\resources\app.asar.unpacked"
  RMDir "$VelaLegacyDir\resources"
  RMDir "$VelaLegacyDir\locales"
  RMDir "$VelaLegacyDir"
  Delete "$SMPROGRAMS\FolioMD.lnk"
  Delete "$DESKTOP\FolioMD.lnk"
vela_uclean_done:
  Return
FunctionEnd


!macro customUnInstall
  ReadRegStr $VelaLegacyDir HKCU "${INSTALL_REGISTRY_KEY}" "LegacyFolioDir"
  Call un.CleanupLegacyInstallDir
  DeleteRegValue HKCU "${INSTALL_REGISTRY_KEY}" "LegacyFolioDir"
!macroend


!endif ; BUILD_UNINSTALLER
