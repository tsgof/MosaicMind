; Advertise Open With only. Never set .md's default value or Windows UserChoice.
!define MOSAIC_MD_PROGID "${BUNDLEID}.MarkdownImport"

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "Software\Classes\${MOSAIC_MD_PROGID}" "" "Markdown import into ${PRODUCTNAME}"
  WriteRegStr SHCTX "Software\Classes\${MOSAIC_MD_PROGID}\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" --open-markdown $\"%1$\""
  WriteRegStr SHCTX "Software\Classes\.md\OpenWithProgids" "${MOSAIC_MD_PROGID}" ""
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ReadRegStr $R0 SHCTX "Software\Classes\${MOSAIC_MD_PROGID}\shell\open\command" ""
  StrCmp $R0 "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" --open-markdown $\"%1$\"" 0 +4
    DeleteRegValue SHCTX "Software\Classes\.md\OpenWithProgids" "${MOSAIC_MD_PROGID}"
    DeleteRegKey SHCTX "Software\Classes\${MOSAIC_MD_PROGID}"
    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
