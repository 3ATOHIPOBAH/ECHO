import { useEffect, useRef, useState } from 'react';
import { apiClient } from '../../services/api';

const imageTypes: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
};

export function photoType(name: string) {
  const extension = name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
  return extension && Object.prototype.hasOwnProperty.call(imageTypes, extension) ? imageTypes[extension] : undefined;
}

export function ChatPhoto({roomId, messageId, name, type}: {
  roomId: string; messageId: number; name: string; type: string;
}) {
  const [nearby, setNearby] = useState(false);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const frame = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = frame.current;
    if (!element || nearby) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setNearby(true);
    }, {rootMargin: '200px'});
    observer.observe(element);
    return () => observer.disconnect();
  }, [nearby]);

  useEffect(() => {
    if (!nearby) return;
    const request = new AbortController();
    let objectUrl: string | undefined;
    void apiClient.roomAttachment(roomId, messageId, request.signal).then(blob => {
      if (request.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob.slice(0, blob.size, type));
      setUrl(objectUrl);
    }).catch(() => { if (!request.signal.aborted) setError('Не удалось загрузить фото'); });
    return () => {
      request.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [roomId, messageId, type, nearby]);

  return <>
    <div ref={frame} className="mt-2">
      {error ? <p className="text-sm text-red-300">{error}</p> : url ?
        <button type="button" aria-label={`Увеличить фото ${name}`}
          className="block w-full overflow-hidden rounded-lg bg-black/10"
          onClick={() => dialog.current?.showModal()}>
          <img src={url} alt={name} onError={() => setError('Файл не удалось открыть как фото')}
            className="mx-auto max-h-80 w-auto max-w-full object-contain" />
        </button> :
        <div className="aspect-video rounded-lg bg-black/10" aria-label="Загружаем фото" />}
    </div>
    <dialog ref={dialog} aria-label="Предпросмотр фото"
      className="echo-glass-settings max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-auto p-4 text-white backdrop:bg-black/70">
      <header className="echo-settings-header mb-3">
        <h3 className="min-w-0 break-all text-sm font-semibold">{name}</h3>
        <button type="button" autoFocus onClick={() => dialog.current?.close()}>Закрыть</button>
      </header>
      {url && <img loading="lazy" src={url} alt={name} className="mx-auto max-h-[72dvh] max-w-full rounded-lg object-contain" />}
    </dialog>
  </>;
}
