!define ECHO_RADMIN_HELPER "${__FILEDIR__}\prepare-radmin.ps1"

!macro NSIS_HOOK_POSTINSTALL
  ${IfNot} ${Silent}
  ${AndIf} $PassiveMode != 1
    InitPluginsDir
    File /oname=$PLUGINSDIR\echo-prepare-radmin.ps1 "${ECHO_RADMIN_HELPER}"
    nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\echo-prepare-radmin.ps1"'
    Pop $0
    Pop $1
    Delete "$PLUGINSDIR\echo-prepare-radmin.ps1"
    ${If} $0 != "0"
      MessageBox MB_OK|MB_ICONEXCLAMATION "ECHO установлен. Radmin VPN можно установить вручную с https://www.radmin-vpn.com/."
    ${EndIf}
  ${EndIf}
!macroend
