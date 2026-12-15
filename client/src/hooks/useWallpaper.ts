import {useEffect, useState, type CSSProperties} from 'react';
import {apiClient} from '../services/api';

export async function prepareWallpaper(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 10 * 1024 * 1024) {
    throw new Error('Выберите JPG, PNG или WebP до 10 МБ');
  }
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode().catch(() => { throw new Error('Не удалось открыть изображение'); });
    const w = image.naturalWidth, h = image.naturalHeight;
    if (!w || !h || w * h > 32_000_000) throw new Error('Выберите фотографию до 32 мегапикселей');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', {alpha: false});
    if (!ctx) throw new Error('Обработка изображений недоступна');
    for (const limit of [1920, 1440, 1080, 800]) {
      const scale = Math.min(1, limit / Math.max(w, h));
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      ctx.fillStyle = '#17182a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', .82);
      if (data.startsWith('data:image/jpeg;base64,') && data.length <= 614400 + 23) return data;
    }
    throw new Error('Не удалось сжать фон. Выберите другую картинку');
  } finally { URL.revokeObjectURL(url); }
}

export function wallpaperStyle(url?: string) {
  return url ? {'--echo-photo': `url("${url}")`} as CSSProperties : undefined;
}

export function useWallpaper(id?: string, background?: string | null) {
  const key = id && background?.startsWith('custom:') ? id + '/' + background : '';
  const [photo, setPhoto] = useState({key: '', url: ''});
  useEffect(() => {
    if (!key || !id) return;
    const controller = new AbortController();
    let url = '';
    let timer: number | undefined;
    async function load(room: string, retry: boolean) {
      try {
        const blob = await apiClient.channelWallpaper(room, controller.signal);
        if (controller.signal.aborted || blob.type !== 'image/jpeg') return;
        url = URL.createObjectURL(blob);
        setPhoto({key, url});
      } catch {
        if (retry && !controller.signal.aborted) timer = window.setTimeout(() => void load(room, false), 3000);
      }
    }
    void load(id, true);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, key]);
  return key && key === photo.key ? photo.url : '';
}
