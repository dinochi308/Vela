; Custom NSIS hooks for the Vela Tauri installer
; (tauri.conf.json > bundle.windows.nsis.installerHooks).
;
; Why this file exists:
; FileAssociation.nsh's APP_ASSOCIATE unconditionally backs the current
; `.ext` default value up into `<fileclass>_backup`, then sets the default
; to our ProgID. When the installer runs over an existing Vela install,
; the current default is already our own ProgID, so the backup is clobbered
; with it and the true original association is lost. On uninstall,
; APP_UNASSOCIATE then "restores" the default to our (just deleted) ProgID,
; leaving a dangling association.
;
; PREINSTALL re-arms the backup with the true original before the standard
; macro writes it; POSTUNINSTALL removes any default that still points at
; the deleted ProgID (or is empty) and cleans the backup residue, so no
; dangling association survives an uninstall.

!macro _VelaFixAssoc EXT
  ReadRegStr $R0 SHELL_CONTEXT "Software\Classes\.${EXT}" ""
  ${If} $R0 == "Vela.Markdown"
    ReadRegStr $R1 SHELL_CONTEXT "Software\Classes\.${EXT}" "Vela.Markdown_backup"
    ${If} $R1 != ""
      ; The default is our own ProgID from a previous install. Restore the
      ; stored original now so APP_ASSOCIATE below re-records it in the
      ; backup instead of backing up our own ProgID.
      WriteRegStr SHELL_CONTEXT "Software\Classes\.${EXT}" "" "$R1"
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro _VelaFixAssoc "md"
  !insertmacro _VelaFixAssoc "markdown"
  !insertmacro _VelaFixAssoc "mdown"
  !insertmacro _VelaFixAssoc "mkd"
!macroend

; APP_ASSOCIATE points Vela.Markdown\DefaultIcon at the app executable, which
; makes .md files look like the Vela app icon. The dedicated "MD" tile icon is
; bundled next to the executable, so point the ProgID at it and ask Explorer
; to refresh file-association icons. SHCTX follows the same shell context the
; association macros wrote to (currentUser -> HKCU, perMachine -> HKLM).
!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHELL_CONTEXT "Software\Classes\Vela.Markdown\DefaultIcon" "" "$\"$INSTDIR\icon-md.ico$\",0"
  !insertmacro UPDATEFILEASSOC
!macroend

!macro _VelaCleanAssoc EXT
  ReadRegStr $R0 SHELL_CONTEXT "Software\Classes\.${EXT}" ""
  ${If} $R0 == "Vela.Markdown"
    ; The backup was clobbered by an earlier install and nothing valid
    ; remains to restore: drop the default so Windows asks for an app
    ; on double-click instead of hitting a deleted ProgID.
    DeleteRegValue SHELL_CONTEXT "Software\Classes\.${EXT}" ""
  ${ElseIf} $R0 == ""
    ; Restored value is empty (fresh machine had no association):
    ; an empty default is no better than a missing one. Remove it.
    DeleteRegValue SHELL_CONTEXT "Software\Classes\.${EXT}" ""
  ${EndIf}
  ; Remove the backup residue left by APP_ASSOCIATE.
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.${EXT}" "Vela.Markdown_backup"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  !insertmacro _VelaCleanAssoc "md"
  !insertmacro _VelaCleanAssoc "markdown"
  !insertmacro _VelaCleanAssoc "mdown"
  !insertmacro _VelaCleanAssoc "mkd"
!macroend
