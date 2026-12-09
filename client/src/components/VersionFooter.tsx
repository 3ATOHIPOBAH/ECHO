import { getVersion } from '@tauri-apps/api/app';
import { isTauri } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';
import { version } from '../../package.json';

const releaseUrl = 'https://github.com/3ATOHIPOBAH/ECHO/releases/latest';
const cacheKey = 'echo.latest-release';

function cachedRelease() {
  try { return localStorage.getItem(cacheKey); }
  catch { return null; }
}

export function VersionFooter() {
  const [current, setCurrent] = useState(version);
  const [latest, setLatest] = useState(cachedRelease);

  useEffect(() => {
    let active = true;
    if (isTauri()) void getVersion().then(value => { if (active) setCurrent(value); }).catch(() => undefined);
    if (!isTauri()) return () => { active = false; };

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    void fetch('https://api.github.com/repos/3ATOHIPOBAH/ECHO/releases/latest', {
      signal: controller.signal,
      headers: { Accept: 'application/vnd.github+json' },
    }).then(async response => {
      if (!response.ok) return;
      const { tag_name } = await response.json();
      if (!active || typeof tag_name !== 'string' || !/^v?\d+\.\d+\.\d+$/.test(tag_name)) return;
      const release = tag_name.replace(/^v/, '');
      setLatest(release);
      localStorage.setItem(cacheKey, release);
    }).catch(() => undefined).finally(() => window.clearTimeout(timeout));

    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, []);

  return <div className="mt-auto flex flex-wrap items-baseline gap-x-2 gap-y-1 px-2 pt-3 text-[11px] text-[#929bb0]">
    <span title="Установленная версия">ECHO {current}</span>
    <a className="underline-offset-2 hover:text-[#c3b9ff] hover:underline" href={releaseUrl} target="_blank" rel="noreferrer"
      title={latest ? 'Последняя известная версия на GitHub' : 'Открыть последний релиз на GitHub'}>
      GitHub{latest && ` ${latest}`}
    </a>
  </div>;
}
