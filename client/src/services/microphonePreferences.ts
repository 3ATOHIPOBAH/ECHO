export function microphoneOnJoin(accountId: string) {
  return localStorage.getItem(`echo.microphone-on-join.${accountId}`) === 'true';
}

export function saveMicrophoneOnJoin(accountId: string, enabled: boolean) {
  localStorage.setItem(`echo.microphone-on-join.${accountId}`, String(enabled));
}

export function claimMicrophoneHint(accountId: string) {
  if (!accountId) return false;
  const key = `echo.microphone-hint.${accountId}`;
  if (localStorage.getItem(key)) return false;
  localStorage.setItem(key, 'true');
  return true;
}
