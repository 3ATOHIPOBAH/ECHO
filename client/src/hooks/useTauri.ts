import { invoke } from '@tauri-apps/api/core';

export function useTauri() {
  const [appReady, setAppReady] = useState(false);
  const [version, setVersion] = useState<string | null>(null);

  async function initialize() {
    try {
      const ver = await invoke<string>('get_version');
      setVersion(ver);
      setAppReady(true);
    } catch (error) {
      console.error('Failed to initialize Tauri:', error);
      setAppReady(true);
    }
  }

  async function checkConnection() {
    try {
      await invoke('get_version');
      return true;
    } catch {
      return false;
    }
  }

  return { appReady, version, checkConnection, initialize };
}

import { useState } from 'react';